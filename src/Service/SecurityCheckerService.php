<?php

namespace App\Service;

use App\Entity\User;
use App\Entity\Credential;
use App\Entity\Notification;
use App\Entity\SharedAccess;
use App\Repository\CredentialRepository;
use App\Repository\NotificationRepository;
use App\Repository\SharedAccessRepository;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\Routing\RouterInterface;

class SecurityCheckerService
{
    public const ROTATION_DAYS_DEFAULT = 120; // ~4 mois
    public const WEAK_BELOW = 40;

    public function __construct(
        private CredentialRepository $credentialRepository,
        private SharedAccessRepository $sharedAccessRepository,
        private EncryptionService $encryptionService,
        private Security $security,
        private NotificationService $notificationService,
        private NotificationRepository $notificationRepository,
        private RouterInterface $router,
    ) {}

    private function decryptWithUserKeys(User $user, string $encrypted): ?string
    {
        $primaryKey = $user->getCredentialEncryptionKey();
        if (is_string($primaryKey) && $primaryKey !== '') {
            $this->encryptionService->setKeyFromUserSecret($primaryKey);
            $plaintext = $this->encryptionService->decrypt($encrypted);
            if ($plaintext !== '') {
                return $plaintext;
            }
        }

        $legacyKey = $user->getApiExtensionToken();
        if (is_string($legacyKey) && $legacyKey !== '' && $legacyKey !== $primaryKey) {
            $this->encryptionService->setKeyFromUserSecret($legacyKey);
            $plaintext = $this->encryptionService->decrypt($encrypted);

            return $plaintext !== '' ? $plaintext : null;
        }

        return null;
    }

    /**
     * @return array{
     *   overallScore:int,
     *   counts: array{total:int, weak:int, reused:int, expired:int, undecipherable:int},
     *   items: array<int, array<string,mixed>>
     * }
     */
    public function buildReportAndNotify(User $viewer, int $rotationDays = self::ROTATION_DAYS_DEFAULT): array
    {
        $report = $this->buildReport($viewer, $rotationDays);

        foreach (($report['items'] ?? []) as $item) {
            $score = (int) ($item['score'] ?? 100);

            if ($score < self::WEAK_BELOW) {
                $credId = (int) ($item['id'] ?? 0);
                if ($credId <= 0) continue;

                $uniqueKey = 'security_checker_'.$viewer->getId().'_cred_'.$credId;

                if (!$this->notificationRepository->existsByUniqueKey($uniqueKey)) {
                    $name = (string) ($item['name'] ?? '');
                    $domain = (string) ($item['domain'] ?? '');

                    // ✅ On envoie des textes simples (ou tu peux faire traduire dans NotificationService)
                    // Ici je te mets la version "clé" en dur + params dans le message (prod propre)
                    $title = 'security_checker.notifications.weak.title';
                    $message = 'security_checker.notifications.weak.message';

                    $this->notificationService->createNotification(
                        $viewer,
                        $title,
                        $message,
                        type: Notification::TYPE_WARNING,
                        actionUrl: $this->router->generate('app_security_checker'),
                        icon: 'fa-solid fa-shield-halved',
                        priority: Notification::PRIORITY_HIGH,
                        uniqueKey: $uniqueKey,
                        // si ton NotificationService supporte des params:
                        // params: ['%name%' => $name, '%domain%' => $domain]
                    );
                }
            }
        }

        return $report;
    }

    public function buildReport(User $viewer, int $rotationDays = self::ROTATION_DAYS_DEFAULT): array
    {
        // 1) Credentials appartenant à l'utilisateur
        $owned = $this->credentialRepository->findBy(['user' => $viewer]);

        // 2) Credentials partagés vers l'utilisateur (guest)
        /** @var SharedAccess[] $shared */
        $shared = $this->sharedAccessRepository->findSharedWith($viewer);

        /** @var Credential[] $allCreds */
        $allCreds = $owned;
        foreach ($shared as $sa) {
            if ($sa->getCredential()) $allCreds[] = $sa->getCredential();
        }

        // Dédup
        $uniq = [];
        foreach ($allCreds as $c) $uniq[$c->getId()] = $c;
        $allCreds = array_values($uniq);

        // 1er passage : déchiffrer + hash reuse
        $plainById = [];
        $sameHash = [];

        foreach ($allCreds as $cred) {
            $owner = $cred->getUser();
            if (!$owner) {
                $plainById[$cred->getId()] = null;
                continue;
            }

            $plain = $this->decryptWithUserKeys($owner, (string) $cred->getPassword());
            $plainById[$cred->getId()] = $plain;

            // Only the viewer's own passwords are compared: a match with a shared one would tell
            // something about a password its owner may have chosen not to show.
            if ($owner === $viewer && $plain !== null && $plain !== '') {
                $sameHash[hash('sha256', $plain)][$cred->getId()] = (string) $cred->getName();
            }
        }

        // 2e passage : analyse
        $items = [];
        $sumScore = 0;
        $countScored = 0;

        $counts = [
            'total' => count($allCreds),
            'weak' => 0,
            'reused' => 0,
            'expired' => 0,
            'undecipherable' => 0,
        ];

        foreach ($allCreds as $cred) {
            $plain = $plainById[$cred->getId()] ?? null;

            $lastChangedAt = $cred->getUpdatedAt() ?? $cred->getCreatedAt();
            $ageDays = $lastChangedAt ? (int) floor((time() - $lastChangedAt->getTimestamp()) / 86400) : null;
            $rotationDue = ($ageDays !== null) ? ($ageDays >= $rotationDays) : false;

            $issues = []; // list<string>, translation keys

            $owned = $cred->getUser() === $viewer;
            $twins = $owned && $plain ? $sameHash[hash('sha256', $plain)] ?? [] : [];
            $reused = count($twins) > 1;
            if ($reused) {
                $issues[] = 'security_checker.issues.reused';
            }

            if ($plain === null) {
                $counts['undecipherable']++;
                $score = 0;
                $labelKey = 'unknown';
                $issues[] = 'security_checker.issues.undecipherable';
            } else {
                [$score, $labelKey, $localIssues] = $this->scorePassword(
                    $plain,
                    (string) $cred->getUsername(),
                    (string) $cred->getDomain(),
                    (string) $cred->getName(),
                );

                $issues = [...$issues, ...$localIssues];

                $sumScore += $score;
                $countScored++;
            }

            if ($plain !== null && $score < self::WEAK_BELOW) $counts['weak']++;
            if ($reused) $counts['reused']++;
            if ($rotationDue) $counts['expired']++;

            $items[] = [
                'id' => $cred->getId(),
                'name' => $cred->getName(),
                'domain' => $cred->getDomain(),
                'username' => $cred->getUsername(),
                'owned' => $owned,
                'owner' => $cred->getUser()?->getEmail(),
                'lastChangedAt' => $lastChangedAt,
                'ageDays' => $ageDays,
                'rotationDue' => $rotationDue,
                'score' => $score,

                'labelKey' => $labelKey,
                'issues' => $issues,
                'sameAs' => $reused ? array_values(array_diff_key($twins, [$cred->getId() => true])) : [],
                'reuseGroup' => $reused ? min(array_keys($twins)) : null,
            ];
        }

        $overallScore = $countScored > 0 ? (int) round($sumScore / $countScored) : 0;

        return [
            'overallScore' => $overallScore,
            'counts' => $counts,
            'items' => $items,
        ];
    }

    /**
     * @return array{0:int,1:string,2:list<string>} score, label key, translation keys of the reasons
     */
    private function scorePassword(string $pwd, string $username, string $domain, string $name): array
    {
        $issues = [];

        $len = mb_strlen($pwd);
        $score = 0;

        // Longueur
        if ($len >= 16) $score += 40;
        elseif ($len >= 12) $score += 30;
        elseif ($len >= 10) $score += 20;
        elseif ($len >= 8) $score += 10;
        else {
            $issues[] = 'security_checker.issues.too_short';
        }

        // Diversité
        $hasLower = (bool) preg_match('/[a-z]/', $pwd);
        $hasUpper = (bool) preg_match('/[A-Z]/', $pwd);
        $hasDigit = (bool) preg_match('/\d/', $pwd);
        $hasSymbol = (bool) preg_match('/[^a-zA-Z0-9]/', $pwd);

        $variety = (int)$hasLower + (int)$hasUpper + (int)$hasDigit + (int)$hasSymbol;
        $score += $variety * 10;

        // Trop commun
        $common = ['password','123456','123456789','qwerty','azerty','admin','welcome','iloveyou'];
        if (in_array(mb_strtolower($pwd), $common, true)) {
            $score -= 50;
            $issues[] = 'security_checker.issues.too_common';
        }

        // Contient username / nom / domaine
        $u = mb_strtolower($username);
        $n = mb_strtolower($name);
        $d = mb_strtolower(preg_replace('#^https?://#', '', $domain));
        $p = mb_strtolower($pwd);

        $leaks = array_filter([$u, $n, $d], fn($x) => $x && mb_strlen($x) >= 3);
        foreach ($leaks as $token) {
            if (str_contains($p, $token)) {
                $score -= 20;
                $issues[] = 'security_checker.issues.contains_account_info';
                break;
            }
        }

        // Séquences simples
        if (preg_match('/(0123|1234|2345|3456|4567|5678|6789|abcd|qwerty|azerty)/i', $pwd)) {
            $score -= 15;
            $issues[] = 'security_checker.issues.simple_sequence';
        }

        // Répétitions
        if (preg_match('/(.)\1\1/', $pwd)) {
            $score -= 10;
            $issues[] = 'security_checker.issues.repetitions';
        }

        $score = max(0, min(100, $score));

        $labelKey = match (true) {
            $score >= 80 => 'strong',
            $score >= 60 => 'good',
            $score >= 40 => 'medium',
            default => 'weak',
        };

        if ($score < self::WEAK_BELOW && $issues === []) {
            $issues[] = 'security_checker.issues.weak_password';
        }

        return [$score, $labelKey, $issues];
    }

    /**
     * The passwords of a report, each in the one list that says what to do about it.
     *
     * @param array<int, array<string,mixed>> $items
     * @return array{weak: list<array<string,mixed>>, unreadable: list<array<string,mixed>>, reused: list<array<string,mixed>>, shared: list<array<string,mixed>>, old: list<array<string,mixed>>, good: list<array<string,mixed>>}
     */
    public function sortByAction(array $items): array
    {
        $lists = ['weak' => [], 'unreadable' => [], 'reused' => [], 'shared' => [], 'old' => [], 'good' => []];

        foreach ($items as $item) {
            $weak = $item['score'] < self::WEAK_BELOW;
            if (!$item['owned'] && !$weak) {
                continue;
            }

            $lists[match (true) {
                !$item['owned'] => 'shared',
                $item['labelKey'] === 'unknown' => 'unreadable',
                $weak => 'weak',
                $item['reuseGroup'] !== null => 'reused',
                $item['rotationDue'] => 'old',
                default => 'good',
            }][] = $item;
        }

        usort($lists['weak'], static fn (array $a, array $b): int => $a['score'] <=> $b['score']);
        usort($lists['reused'], static fn (array $a, array $b): int => $a['reuseGroup'] <=> $b['reuseGroup']);
        usort($lists['old'], static fn (array $a, array $b): int => $b['ageDays'] <=> $a['ageDays']);

        return $lists;
    }

    /**
     * Out of 100: the part of the person's passwords that are both strong and used once.
     * Each password that is changed moves it, and 100 can be reached.
     *
     * @param array<string, list<array<string,mixed>>> $lists see sortByAction()
     */
    public function scoreOf(array $lists): int
    {
        $safe = count($lists['good']) + count($lists['old']);
        $total = $safe + count($lists['weak']) + count($lists['reused']) + count($lists['unreadable']);

        return $total === 0 ? 0 : intdiv(100 * $safe, $total);
    }
}
