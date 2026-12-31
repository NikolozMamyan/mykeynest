<?php

namespace App\Controller\Front;

use App\Entity\Credential;
use App\Entity\SharedAccess;
use App\Entity\Team;
use App\Entity\User;
use App\Service\CredentialCountProvider;
use App\Service\DashboardInsights;
use App\Service\SubscriptionPlanService;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

final class DashboardPageController extends AbstractController
{
    public function __construct(
        private readonly DashboardInsights $insights,
        private readonly SubscriptionPlanService $subscriptionPlans,
        private readonly CredentialCountProvider $credentialCounts,
    ) {}

    #[Route('/app/dashboard', name: 'app_dashboard')]
    public function index(EntityManagerInterface $em): Response
    {
        /** @var User|null $user */
        $user = $this->getUser();
        if (!$user) {
            return $this->redirectToRoute('show_login');
        }

        $credentialsCount = $this->credentialCounts->getForUser($user);
        $sharedCount = (int) $em->getRepository(SharedAccess::class)->count(['owner' => $user]);
        $credentialLimit = $this->subscriptionPlans->getLimit($user, SubscriptionPlanService::LIMIT_CREDENTIALS);
        $shareLimit = $this->subscriptionPlans->getLimit($user, SubscriptionPlanService::LIMIT_SHARES);
        $teamLimit = $this->subscriptionPlans->getLimit($user, SubscriptionPlanService::LIMIT_TEAMS);
        $nest = $this->insights->nest($user);
        $todo = $this->insights->todo($user, $nest);
        $protection = $this->insights->protection($user);

        return $this->render('dashboard/index.html.twig', [
            'nest' => $nest,
            'credentialsCount' => $credentialsCount,
            // As many rows as in the list beside it.
            'quickAccess' => $this->insights->quickAccess($user, max(3, count($todo))),
            'todo' => $todo,
            'protection' => $protection,
            'firstSteps' => $this->insights->firstSteps($user, $credentialsCount, $sharedCount, $protection['extension']),
            'activity' => $this->recentActivity($em, $user),
            'teams' => $em->getRepository(Team::class)->findBy(['owner' => $user], ['createdAt' => 'DESC'], 4),
            'planAccess' => [
                'canCreateTeam' => $teamLimit === null || $em->getRepository(Team::class)->count(['owner' => $user]) < $teamLimit,
                'canCreateCredential' => $credentialLimit === null || $credentialsCount < $credentialLimit,
                'canCreateShare' => $shareLimit === null || $sharedCount < $shareLimit,
                'credentialImport' => $this->subscriptionPlans->hasFeature($user, SubscriptionPlanService::FEATURE_CREDENTIAL_IMPORT),
            ],
        ]);
    }

    /** @return list<array{type: string, name: ?string, domain: ?string, email: ?string, at: ?\DateTimeImmutable}> */
    private function recentActivity(EntityManagerInterface $em, User $user): array
    {
        $activity = [];
        foreach ($em->getRepository(Credential::class)->findBy(['user' => $user], ['createdAt' => 'DESC'], 4) as $credential) {
            $activity[] = ['type' => 'added', 'name' => $credential->getName(), 'domain' => $credential->getDomain(), 'email' => null, 'at' => $credential->getCreatedAt()];
        }
        foreach ($em->getRepository(SharedAccess::class)->findBy(['owner' => $user], ['createdAt' => 'DESC'], 4) as $share) {
            $activity[] = [
                'type' => 'shared',
                'name' => $share->getCredential()?->getName(),
                'domain' => $share->getCredential()?->getDomain(),
                'email' => $share->getGuest()?->getEmail(),
                'at' => $share->getCreatedAt(),
            ];
        }
        usort($activity, static fn (array $a, array $b): int => $b['at'] <=> $a['at']);

        return array_slice($activity, 0, 4);
    }
}
