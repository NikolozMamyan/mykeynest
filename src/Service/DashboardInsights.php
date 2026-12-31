<?php

namespace App\Service;

use App\Entity\Credential;
use App\Entity\DraftPassword;
use App\Entity\ExtensionClient;
use App\Entity\SharedAccess;
use App\Entity\User;
use App\Entity\UserSession;
use App\Repository\CredentialRepository;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Contracts\Cache\CacheInterface;
use Symfony\Contracts\Cache\ItemInterface;

/**
 * What the home page shows: the state of every password, what needs attention,
 * and the first steps of a new account.
 */
final class DashboardInsights
{
    private const MAX_CELLS = 42;
    /** Full rows of the comb at its widest (rows of nine and eight cells). */
    private const COMB_SIZES = [26, 34, 43];

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly CredentialRepository $credentials,
        private readonly SecurityCheckerService $checker,
        private readonly SubscriptionPlanService $plans,
        private readonly EmailTwoFactorPolicy $emailTwoFactor,
        private readonly CacheInterface $cache,
    ) {
    }

    public static function reportCacheKey(?int $userId): string
    {
        return 'security_check_user_'.($userId ?? 0);
    }

    /**
     * The user's own passwords, each in one of three states: "weak" (or unreadable),
     * "reused" or "good". Which password is in which state belongs to the plans with
     * the security check; the others get the counts.
     *
     * @return array{total: int, good: int, reused: int, weak: int, detailed: bool, cells: list<array{id: int, name: string, domain: string, state: ?string}>, more: int, empty: int, limit: ?int}
     */
    public function nest(User $user): array
    {
        // Every password is decrypted for this report, hence the short cache.
        $report = $this->cache->get(self::reportCacheKey($user->getId()), function (ItemInterface $item) use ($user): array {
            $item->expiresAfter(300);

            return $this->checker->buildReport($user, SecurityCheckerService::ROTATION_DAYS_DEFAULT);
        });

        $detailed = $this->plans->hasFeature($user, SubscriptionPlanService::FEATURE_SECURITY_CHECKER);
        $counts = ['good' => 0, 'reused' => 0, 'weak' => 0];
        $cells = [];
        foreach ($report['items'] as $item) {
            if (!$item['owned']) {
                continue;
            }
            $state = match (true) {
                $item['score'] < SecurityCheckerService::WEAK_BELOW => 'weak',
                $item['reuseGroup'] !== null => 'reused',
                default => 'good',
            };
            ++$counts[$state];
            $cells[] = [
                'id' => (int) $item['id'],
                'name' => (string) $item['name'],
                'domain' => (string) $item['domain'],
                'state' => $detailed ? $state : null,
            ];
        }

        $total = count($cells);
        if ($total > self::MAX_CELLS && $detailed) {
            // Too many to show them all: keep the ones that need attention.
            usort($cells, static fn (array $a, array $b): int => ($a['state'] === 'good') <=> ($b['state'] === 'good'));
        }
        $limit = $this->plans->getLimit($user, SubscriptionPlanService::LIMIT_CREDENTIALS);
        $room = $limit;
        foreach (self::COMB_SIZES as $size) {
            $room ??= $total < $size ? $size : null;
        }

        return [
            'total' => $total,
            ...$counts,
            'detailed' => $detailed,
            'cells' => array_slice($cells, 0, self::MAX_CELLS),
            'more' => max(0, $total - self::MAX_CELLS),
            'empty' => max(0, min(self::MAX_CELLS, $room ?? 0) - $total),
            'limit' => $limit,
        ];
    }

    /** @return list<Credential> pinned passwords first, then the latest */
    public function quickAccess(User $user, int $max = 5): array
    {
        return $this->credentials->findByUser($user, $max);
    }

    /**
     * @param array{weak: int, reused: int, detailed: bool} $nest
     * @return list<array{key: string, icon: string, route: string, routeParams: array<string, int>, params: array<string, int|string>}>
     */
    public function todo(User $user, array $nest): array
    {
        $todo = [];
        $add = static function (string $key, string $icon, string $route, array $params = [], array $routeParams = []) use (&$todo): void {
            $todo[] = compact('key', 'icon', 'route', 'routeParams', 'params');
        };

        foreach ($this->sharesNeedingAnswer($user) as $share) {
            $params = ['%email%' => (string) $share->getGuest()?->getEmail(), '%name%' => (string) $share->getCredential()?->getName()];
            $share->getExtensionRequestedAt() !== null
                ? $add('extension_request', 'clock', 'shared_access_validity', $params, ['id' => (int) $share->getId()])
                : $add('share_ending', 'hourglass', 'shared_access_validity', $params + ['%date%' => $share->getExpiresAt()?->format('d/m/Y') ?? ''], ['id' => (int) $share->getId()]);
        }
        if ($nest['detailed'] && $nest['weak'] > 0) {
            $add('weak', 'unlocked', 'app_security_checker', ['%count%' => $nest['weak']]);
        }
        if ($nest['detailed'] && $nest['reused'] > 0) {
            $add('reused', 'twins', 'app_security_checker', ['%count%' => $nest['reused']]);
        }
        if (!$nest['detailed'] && $nest['weak'] + $nest['reused'] > 0) {
            $add('to_strengthen', 'unlocked', 'app_subscription', ['%count%' => $nest['weak'] + $nest['reused']]);
        }
        if ($this->emailTwoFactor->isAvailableFor($user) && !$user->isEmailTwoFactorEnabled()) {
            $add('two_factor', 'mailcheck', 'app_user_preferences');
        }
        $drafts = (int) $this->em->getRepository(DraftPassword::class)->count(['user' => $user]);
        if ($drafts > 0) {
            $add('drafts', 'wand', 'app_generator', ['%count%' => $drafts]);
        }

        return array_slice($todo, 0, 5);
    }

    /** @return array{devices: int, extension: bool, twoFactor: bool, twoFactorAvailable: bool} */
    public function protection(User $user): array
    {
        $devices = $this->em->createQueryBuilder()
            ->select('COUNT(DISTINCT session.deviceId)')
            ->from(UserSession::class, 'session')
            ->andWhere('session.user = :user')
            ->andWhere('session.isRevoked = false')
            ->andWhere('session.isBlocked = false')
            ->andWhere('session.expiresAt > :now')
            ->setParameter('user', $user)
            ->setParameter('now', new \DateTimeImmutable())
            ->getQuery()
            ->getSingleScalarResult();

        return [
            'devices' => (int) $devices,
            'extension' => $this->em->getRepository(ExtensionClient::class)->count(['user' => $user, 'isRevoked' => false, 'isBlocked' => false]) > 0,
            'twoFactor' => $this->emailTwoFactor->isEnabledFor($user),
            'twoFactorAvailable' => $this->emailTwoFactor->isAvailableFor($user),
        ];
    }

    /**
     * Getting started, for accounts that are still small.
     *
     * @return array{done: int, steps: array<string, bool>}|null null once there is nothing left to show
     */
    public function firstSteps(User $user, int $credentialCount, int $shareCount, bool $extension): ?array
    {
        if ($credentialCount >= 5) {
            return null;
        }

        $steps = [
            'account' => true,
            'password' => $credentialCount > 0,
            'extension' => $extension,
            'share' => $shareCount > 0,
        ];
        $done = count(array_filter($steps));

        return $done === count($steps) ? null : ['done' => $done, 'steps' => $steps];
    }

    /** @return list<SharedAccess> */
    private function sharesNeedingAnswer(User $user): array
    {
        return $this->em->createQueryBuilder()
            ->select('share', 'credential', 'guest')
            ->from(SharedAccess::class, 'share')
            ->join('share.credential', 'credential')
            ->join('share.guest', 'guest')
            ->andWhere('share.owner = :user')
            ->andWhere('share.expiresAt > :now')
            ->andWhere('share.expiresAt < :soon OR share.extensionRequestedAt IS NOT NULL')
            ->setParameter('user', $user)
            ->setParameter('now', new \DateTimeImmutable())
            ->setParameter('soon', new \DateTimeImmutable('+3 days'))
            ->orderBy('share.expiresAt', 'ASC')
            ->setMaxResults(3)
            ->getQuery()
            ->getResult();
    }
}
