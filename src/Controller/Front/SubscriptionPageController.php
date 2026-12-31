<?php

namespace App\Controller\Front;

use App\Entity\User;
use App\Repository\SharedAccessRepository;
use App\Service\CredentialCountProvider;
use App\Service\StripeBillingService;
use App\Service\StripePlanCatalog;
use App\Service\SubscriptionPlanService;
use Psr\Log\LoggerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\RedirectResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Contracts\Translation\TranslatorInterface;

final class SubscriptionPageController extends AbstractController
{
    public function __construct(
        private readonly SubscriptionPlanService $subscriptionPlans,
        private readonly StripeBillingService $stripeBilling,
        private readonly StripePlanCatalog $stripePlans,
        private readonly TranslatorInterface $translator,
        private readonly LoggerInterface $logger,
        private readonly CredentialCountProvider $credentialCounts,
        private readonly SharedAccessRepository $shares,
    ) {
    }

    #[Route('/app/subscription', name: 'app_subscription')]
    #[Route('/app/subscription/pro', name: 'app_subscription_pro')]
    #[Route('/app/contact', name: 'app_contact')]
    public function index(): Response
    {
        $user = $this->getUser();
        if (!$user instanceof User) {
            return $this->redirectToRoute('show_login');
        }

        return $this->render('subscription/index.html.twig', [
            'currentPlan' => $this->subscriptionPlans->getPlanForUser($user),
            'subscription' => $user->getUserSubscription(),
            'usage' => [
                'credentials' => $this->credentialCounts->getForUser($user),
                'credentialLimit' => $this->subscriptionPlans->getLimit($user, SubscriptionPlanService::LIMIT_CREDENTIALS),
                'shares' => $this->shares->count(['owner' => $user]),
                'shareLimit' => $this->subscriptionPlans->getLimit($user, SubscriptionPlanService::LIMIT_SHARES),
            ],
            'teamMinimumSeats' => $this->stripePlans->getTeamMinimumSeats(),
            'teamMaximumSeats' => $this->stripePlans->getTeamMaximumSeats(),
        ]);
    }

    #[Route('/app/subscription/manage/cancel', name: 'app_subscription_cancel_period_end', methods: ['POST'])]
    public function cancelAtPeriodEnd(Request $request): RedirectResponse
    {
        /** @var User|null $user */
        $user = $this->getUser();
        if (!$user instanceof User) {
            return $this->redirectToRoute('show_login');
        }
        if (!$this->isCsrfTokenValid('subscription_cancel_period_end', $request->request->getString('_token'))) {
            $this->addFlash('error', $this->translator->trans('subscription.manage.invalid_csrf'));

            return $this->redirectToRoute('app_subscription');
        }

        try {
            $subscription = $this->stripeBilling->setCancellationAtPeriodEnd($user, true);
            $date = $subscription->getCurrentPeriodEnd()?->format($this->translator->trans('common.date'));
            $this->addFlash('success', $date !== null
                ? $this->translator->trans('subscription.manage.cancel_scheduled', ['%date%' => $date])
                : $this->translator->trans('plans.now.ends_unknown'));
        } catch (\Throwable $exception) {
            $this->logger->error('Unable to schedule Stripe subscription cancellation.', [
                'user_id' => $user->getId(),
                'message' => $exception->getMessage(),
            ]);
            $this->addFlash('error', $this->translator->trans('subscription.manage.cancel_error'));
        }

        return $this->redirectToRoute('app_subscription');
    }

    #[Route('/app/subscription/manage/resume', name: 'app_subscription_resume', methods: ['POST'])]
    public function resume(Request $request): RedirectResponse
    {
        /** @var User|null $user */
        $user = $this->getUser();
        if (!$user instanceof User) {
            return $this->redirectToRoute('show_login');
        }
        if (!$this->isCsrfTokenValid('subscription_resume', $request->request->getString('_token'))) {
            $this->addFlash('error', $this->translator->trans('subscription.manage.invalid_csrf'));

            return $this->redirectToRoute('app_subscription');
        }

        try {
            $this->stripeBilling->setCancellationAtPeriodEnd($user, false);
            $this->addFlash('success', $this->translator->trans('subscription.manage.resumed'));
        } catch (\Throwable $exception) {
            $this->logger->error('Unable to revoke Stripe subscription cancellation.', [
                'user_id' => $user->getId(),
                'message' => $exception->getMessage(),
            ]);
            $this->addFlash('error', $this->translator->trans('subscription.manage.resume_error'));
        }

        return $this->redirectToRoute('app_subscription');
    }

    #[Route('/app/subscription/manage/upgrade-team', name: 'app_subscription_upgrade_team', methods: ['POST'])]
    public function upgradeTeam(Request $request): RedirectResponse
    {
        /** @var User|null $user */
        $user = $this->getUser();
        if (!$user instanceof User) {
            return $this->redirectToRoute('show_login');
        }
        if (!$this->isCsrfTokenValid('subscription_upgrade_team', $request->request->getString('_token'))) {
            $this->addFlash('error', $this->translator->trans('subscription.manage.invalid_csrf'));

            return $this->redirectToRoute('app_subscription');
        }

        $quantity = $request->request->getInt('quantity');
        [$minimum, $maximum] = [$this->stripePlans->getTeamMinimumSeats(), $this->stripePlans->getTeamMaximumSeats()];
        if ($quantity < $minimum || $quantity > $maximum) {
            $this->addFlash('warning', $this->translator->trans('plans.flash.seats', ['%min%' => $minimum, '%max%' => $maximum]));

            return $this->redirectToRoute('app_subscription');
        }

        try {
            $result = $this->stripeBilling->upgradeProToTeam($user, $quantity);
            if (!$result['completed'] && is_string($result['paymentUrl'])) {
                return $this->redirect($result['paymentUrl']);
            }

            $this->addFlash('success', $this->translator->trans('subscription.manage.upgrade_success'));
        } catch (\Throwable $exception) {
            $this->logger->error('Unable to upgrade Stripe subscription from PRO to Team.', [
                'user_id' => $user->getId(),
                'quantity' => $quantity,
                'message' => $exception->getMessage(),
            ]);
            $this->addFlash('error', $this->translator->trans('subscription.manage.upgrade_error'));
        }

        return $this->redirectToRoute('app_subscription');
    }

    #[Route('/app/subscription/checkout/pro', name: 'app_subscription_checkout_pro', methods: ['GET'])]
    public function checkoutPro(): RedirectResponse
    {
        return $this->startCheckout(SubscriptionPlanService::PLAN_PRO, false);
    }

    #[Route('/app/subscription/checkout/team', name: 'app_subscription_checkout_team', methods: ['GET'])]
    public function checkoutTeam(): RedirectResponse
    {
        return $this->startCheckout(SubscriptionPlanService::PLAN_TEAM, false);
    }

    #[Route('/pricing/pro/checkout', name: 'app_public_subscription_checkout_pro', methods: ['GET'])]
    public function publicCheckoutPro(): RedirectResponse
    {
        return $this->startCheckout(SubscriptionPlanService::PLAN_PRO, true);
    }

    #[Route('/pricing/team/checkout', name: 'app_public_subscription_checkout_team', methods: ['GET'])]
    public function publicCheckoutTeam(): RedirectResponse
    {
        return $this->startCheckout(SubscriptionPlanService::PLAN_TEAM, true);
    }

    #[Route('/app/subscription/success', name: 'app_subscription_success', methods: ['GET'])]
    public function success(Request $request): Response
    {
        $sessionId = trim((string) $request->query->get('session_id', ''));
        $stripeMode = trim((string) $request->query->get('stripe_mode', ''));
        /** @var User|null $user */
        $user = $this->getUser();
        $synchronized = false;

        if ($sessionId !== '' && $user !== null) {
            try {
                $synchronized = $this->stripeBilling->synchronizeCheckoutSession(
                    $sessionId,
                    $user,
                    stripeMode: $stripeMode !== '' ? $stripeMode : null,
                )?->isActive() ?? false;
            } catch (\Symfony\Component\Security\Core\Exception\AccessDeniedException $exception) {
                throw $exception;
            } catch (\Throwable $exception) {
                $this->logger->error('Authenticated Stripe Checkout synchronization failed.', [
                    'session_id' => $sessionId,
                    'user_id' => $user->getId(),
                    'message' => $exception->getMessage(),
                ]);
            }
        }

        return $this->render('subscription/success.html.twig', [
            'synchronized' => $synchronized,
            'currentPlan' => $user !== null ? $this->subscriptionPlans->getPlanForUser($user) : null,
        ]);
    }

    #[Route('/app/subscription/status', name: 'app_subscription_status', methods: ['GET'])]
    public function status(): JsonResponse
    {
        /** @var User|null $user */
        $user = $this->getUser();

        return $this->json([
            'active' => $user?->hasActiveSubscription() ?? false,
            'plan' => $user?->getUserSubscription()?->getPlanCode(),
        ]);
    }

    #[Route('/app/subscription/cancel', name: 'app_subscription_cancel', methods: ['GET'])]
    public function cancel(Request $request): Response
    {
        return $this->render('subscription/cancel.html.twig', [
            'plan' => $this->normalizePlanQuery($request),
        ]);
    }

    #[Route('/pricing/pro/success', name: 'app_public_subscription_success', methods: ['GET'])]
    public function publicSuccess(Request $request): Response
    {
        return $this->handlePublicSuccess($request, SubscriptionPlanService::PLAN_PRO);
    }

    #[Route('/pricing/team/success', name: 'app_public_subscription_success_team', methods: ['GET'])]
    public function publicTeamSuccess(Request $request): Response
    {
        return $this->handlePublicSuccess($request, SubscriptionPlanService::PLAN_TEAM);
    }

    #[Route('/pricing/pro/cancel', name: 'app_public_subscription_cancel', methods: ['GET'])]
    public function publicCancel(): Response
    {
        return $this->render('subscription/public_cancel.html.twig', [
            'plan' => SubscriptionPlanService::PLAN_PRO,
            'retryRoute' => 'app_public_subscription_checkout_pro',
        ]);
    }

    #[Route('/pricing/team/cancel', name: 'app_public_subscription_cancel_team', methods: ['GET'])]
    public function publicTeamCancel(): Response
    {
        return $this->render('subscription/public_cancel.html.twig', [
            'plan' => SubscriptionPlanService::PLAN_TEAM,
            'retryRoute' => 'app_public_subscription_checkout_team',
        ]);
    }

    #[Route('/app/subscription/portal', name: 'app_subscription_portal', methods: ['GET'])]
    public function portal(): RedirectResponse
    {
        /** @var User|null $user */
        $user = $this->getUser();
        try {
            $portalUrl = $user ? $this->stripeBilling->createPortalUrl($user) : null;
        } catch (\Throwable $exception) {
            $this->logger->error('Unable to create Stripe Billing Portal Session.', [
                'user_id' => $user?->getId(),
                'message' => $exception->getMessage(),
            ]);
            $this->addFlash('error', $this->translator->trans('plans.flash.portal'));
            $portalUrl = null;
        }

        return $portalUrl ? $this->redirect($portalUrl) : $this->redirectToRoute('app_subscription');
    }

    private function startCheckout(string $planCode, bool $publicCheckout): RedirectResponse
    {
        /** @var User|null $user */
        $user = $this->getUser();
        if (!$publicCheckout && $user === null) {
            return $this->redirectToRoute('show_login');
        }

        if ($user?->hasActiveSubscription()) {
            try {
                $portalUrl = $this->stripeBilling->createPortalUrl($user);
                if ($portalUrl) {
                    return $this->redirect($portalUrl);
                }
            } catch (\Throwable $exception) {
                $this->logger->error('Unable to redirect an active subscriber to Stripe Billing Portal.', [
                    'user_id' => $user->getId(),
                    'message' => $exception->getMessage(),
                ]);
            }

            $this->addFlash('info', $this->translator->trans('plans.flash.already'));

            return $this->redirectToRoute('app_subscription');
        }

        try {
            $session = $this->stripeBilling->createCheckoutSession($user, $planCode, $publicCheckout);

            return $this->redirect((string) $session->url);
        } catch (\Throwable $exception) {
            $this->logger->error('Unable to create Stripe Checkout Session.', [
                'user_id' => $user?->getId(),
                'plan' => $planCode,
                'public_checkout' => $publicCheckout,
                'message' => $exception->getMessage(),
            ]);
            $this->addFlash('error', $this->translator->trans('plans.flash.checkout'));

            return $publicCheckout
                ? $this->redirectToRoute('site_pricing')
                : $this->redirectToRoute('app_subscription');
        }
    }

    private function handlePublicSuccess(Request $request, string $planCode): Response
    {
        $sessionId = trim((string) $request->query->get('session_id', ''));
        $stripeMode = trim((string) $request->query->get('stripe_mode', ''));
        $synchronized = false;

        if ($sessionId !== '') {
            try {
                $synchronized = $this->stripeBilling->synchronizeCheckoutSession(
                    $sessionId,
                    stripeMode: $stripeMode !== '' ? $stripeMode : null,
                )?->isActive() ?? false;
            } catch (\Throwable $exception) {
                $this->logger->error('Public Stripe Checkout synchronization failed.', [
                    'session_id' => $sessionId,
                    'plan' => $planCode,
                    'message' => $exception->getMessage(),
                ]);
            }
        }

        return $this->render('subscription/public_success.html.twig', [
            'plan' => $planCode,
            'synchronized' => $synchronized,
        ]);
    }

    private function normalizePlanQuery(Request $request): string
    {
        return mb_strtolower((string) $request->query->get('plan')) === SubscriptionPlanService::PLAN_TEAM
            ? SubscriptionPlanService::PLAN_TEAM
            : SubscriptionPlanService::PLAN_PRO;
    }
}
