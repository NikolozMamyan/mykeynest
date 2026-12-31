<?php

namespace App\Controller\Front;

use App\Entity\Credential;
use App\Entity\SharedAccess;
use App\Entity\User;
use App\Repository\CredentialRepository;
use App\Repository\SharedAccessRepository;
use App\Repository\UserRepository;
use App\Service\CredentialAccessPolicy;
use App\Service\MailerService;
use App\Service\SharedAccessNotifier;
use App\Service\SharedAccessValidityManager;
use App\Service\SubscriptionPlanService;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Log\LoggerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\RateLimiter\RateLimiterFactory;
use Symfony\Component\Routing\Annotation\Route;
use Symfony\Component\Routing\Generator\UrlGeneratorInterface;
use Symfony\Component\HttpFoundation\RedirectResponse;
use Symfony\Contracts\Translation\TranslatorInterface;

class SharedAccessController extends AbstractController
{
    /** What was typed in the form, given back when the share could not be made. */
    private const ENTERED_FLASH = 'share_entered';

    public function __construct(
        private RateLimiterFactory $shareInvitationLimiter,
        private SubscriptionPlanService $subscriptionPlans,
        private TranslatorInterface $translator,
        private SharedAccessValidityManager $validity,
    ) {
    }

    /** @param list<Credential> $credentials what the owner lends */
    private function sendGuestInvitationEmail(
        MailerService $mailer,
        UrlGeneratorInterface $urlGenerator,
        User $guest,
        User $owner,
        array $credentials,
        \DateTimeImmutable $expiresAt
    ): void {
        $guestRegisterUrl = $urlGenerator->generate(
            'app_guest_register',
            ['token' => $guest->getApiToken(), 'email' => $guest->getEmail()],
            UrlGeneratorInterface::ABSOLUTE_URL
        );

        $guestPreviewUrl = $urlGenerator->generate(
            'app_guest_shared_preview',
            ['token' => $guest->getApiToken(), 'email' => $guest->getEmail()],
            UrlGeneratorInterface::ABSOLUTE_URL
        );

        $mailer->send(
            $guest->getEmail(),
            null,
            'emails/register_guest.html.twig',
            [
                'user' => $guest,
                'owner' => $owner,
                'credentials' => $credentials,
                'guest_register' => $guestRegisterUrl,
                'guest_preview' => $guestPreviewUrl,
                'expiresAt' => $expiresAt,
            ]
        );
    }

    #[Route('/app/shared-access', name: 'shared_access_index', methods: ['GET'])]
    public function index(Request $request, SharedAccessRepository $sharedAccessRepository): Response
    {
        $user = $this->getUser();
        if (!$user instanceof User) {
            throw $this->createAccessDeniedException();
        }

        $sharedByMe = $sharedAccessRepository->findGivenBy($user);
        $sharedWithMe = $sharedAccessRepository->findReceivedBy($user);
        $shareLimit = $this->subscriptionPlans->getLimit($user, SubscriptionPlanService::LIMIT_SHARES);

        $people = [];
        foreach ($sharedByMe as $share) {
            $people[$share->getGuest()->getId()][] = $share;
        }

        $extensionUrls = [];
        foreach ($sharedWithMe as $share) {
            if ($share->getExpiresAt() !== null) {
                $extensionUrls[$share->getId()] = $this->validity->extensionRequestUrl($share);
            }
        }

        $view = (string) $request->query->get('view', $sharedByMe === [] && $sharedWithMe !== [] ? 'received' : 'given');

        return $this->render('shared_access/index.html.twig', [
            'people' => $people,
            'givenCount' => count($sharedByMe),
            'sharedWithMe' => $sharedWithMe,
            'extensionUrls' => $extensionUrls,
            'received' => $view === 'received',
            'shareLimit' => $shareLimit,
            'canCreateShare' => $shareLimit === null || count($sharedByMe) < $shareLimit,
        ]);
    }

    #[Route('/app/shared-access/new', name: 'shared_access_new', methods: ['GET', 'POST'])]
    public function new(
        Request $request,
        EntityManagerInterface $entityManager,
        UserRepository $userRepository,
        MailerService $mailer,
        LoggerInterface $logger,
        UrlGeneratorInterface $urlGenerator,
        CredentialRepository $credentialRepository,
        SharedAccessNotifier $notifier
    ): Response {
        /** @var User $owner */
        $owner = $this->getUser();
        $this->denyAccessUnlessGranted('IS_AUTHENTICATED_FULLY');

        if (!$owner) {
            throw $this->createAccessDeniedException();
        }

        $planLimit = $this->subscriptionPlans->getLimit($owner, SubscriptionPlanService::LIMIT_SHARES);

        if ($request->isMethod('POST')) {
            if (!$this->isCsrfTokenValid('share_access', (string) $request->request->get('_token'))) {
                throw $this->createAccessDeniedException();
            }
            return $this->handleShareSubmission(
                $request,
                $owner,
                $entityManager,
                $userRepository,
                $mailer,
                $logger,
                $urlGenerator,
                $credentialRepository,
                $notifier,
                $planLimit,
                $this->generateUrl('shared_access_index', ['view' => 'given']),
                $this->generateUrl('shared_access_new')
            );
        }

        return $this->render('shared_access/new.html.twig', [
            'credentials' => $credentialRepository->findBy(['user' => $owner], ['name' => 'ASC']),
            'entered' => $request->getSession()->getFlashBag()->get(self::ENTERED_FLASH)[0] ?? [],
        ]);
    }

    #[Route('/app/shared-access/quick', name: 'shared_access_quick', methods: ['POST'])]
    public function quickShare(
        Request $request,
        EntityManagerInterface $entityManager,
        UserRepository $userRepository,
        MailerService $mailer,
        LoggerInterface $logger,
        UrlGeneratorInterface $urlGenerator,
        CredentialRepository $credentialRepository,
        SharedAccessNotifier $notifier
    ): Response {
        /** @var User $owner */
        $owner = $this->getUser();
        $this->denyAccessUnlessGranted('IS_AUTHENTICATED_FULLY');

        if (!$owner) {
            throw $this->createAccessDeniedException();
        }

        if (!$this->isCsrfTokenValid('quick_share', (string) $request->request->get('_token'))) {
            $this->addFlash('error', $this->translator->trans('credential.index.quick_share.invalid_request'));

            return $this->redirectToRoute('app_credential');
        }

        $credentialId = $request->request->getInt('credential_id');
        $request->request->set('credentials', $credentialId > 0 ? [$credentialId] : []);
        $returnUrl = $credentialId > 0 && $request->request->getBoolean('back_to_credential')
            ? $this->generateUrl('credential_show', ['id' => $credentialId])
            : $this->generateUrl('app_credential');

        return $this->handleShareSubmission(
            $request,
            $owner,
            $entityManager,
            $userRepository,
            $mailer,
            $logger,
            $urlGenerator,
            $credentialRepository,
            $notifier,
            $this->subscriptionPlans->getLimit($owner, SubscriptionPlanService::LIMIT_SHARES),
            $returnUrl
        );
    }

    #[Route('/app/shared-access/{id}/revoke', name: 'shared_access_revoke', methods: ['POST'])]
    public function revoke(
        Request $request,
        SharedAccess $sharedAccess,
        EntityManagerInterface $entityManager,
        SharedAccessNotifier $notifier
    ): Response {
        if ($sharedAccess->getOwner() !== $this->getUser()) {
            throw $this->createAccessDeniedException('Vous n\'etes pas autorise a revoquer cet acces partage.');
        }

        if ($this->isCsrfTokenValid('revoke' . $sharedAccess->getId(), $request->request->get('_token'))) {
            $guest = $sharedAccess->getGuest();
            $owner = $sharedAccess->getOwner();
            $credential = $sharedAccess->getCredential();

            $entityManager->remove($sharedAccess);
            $entityManager->flush();

            if ($guest && $owner && $credential) {
                $notifier->notifyShareRevoked($guest, $owner, $credential);
            }

            $this->addFlash('success', $this->translator->trans('share.flash.removed', [
                '%email%' => $guest?->getEmail(),
                '%name%' => $credential?->getName(),
            ]));
        }

        return $this->redirectToRoute('shared_access_index', ['view' => 'given']);
    }

    #[Route('/app/shared-access/view/{id}', name: 'shared_access_view_credential', methods: ['GET'])]
    public function viewSharedCredential(
        SharedAccess $sharedAccess,
        CredentialAccessPolicy $accessPolicy,
    ): Response {
        $user = $this->getUser();

        if ($sharedAccess->getGuest() !== $user) {
            throw $this->createAccessDeniedException('Vous n\'etes pas autorise a voir cet identifiant.');
        }

        if ($sharedAccess->isExpired()) {
            $this->addFlash('info', 'share.flash.ended');

            return $this->redirectToRoute('shared_access_index', ['view' => 'received']);
        }

        $credential = $sharedAccess->getCredential();
        $owner = $sharedAccess->getOwner();

        return $this->render('shared_access/view_credential.html.twig', [
            'share' => $sharedAccess,
            'credential' => $credential,
            'canRevealPassword' => $user instanceof User
                && $credential !== null
                && $accessPolicy->canRevealPassword($user, $credential),
            'owner' => $owner,
        ]);
    }

    private function handleShareSubmission(
        Request $request,
        User $owner,
        EntityManagerInterface $entityManager,
        UserRepository $userRepository,
        MailerService $mailer,
        LoggerInterface $logger,
        UrlGeneratorInterface $urlGenerator,
        CredentialRepository $credentialRepository,
        SharedAccessNotifier $notifier,
        ?int $planLimit,
        string $successUrl,
        ?string $retryUrl = null
    ): RedirectResponse {
        $email = strtolower(trim((string) $request->request->get('email')));
        $credentialIds = array_unique(array_map('intval', $request->request->all('credentials')));
        $canRevealPassword = $request->request->getBoolean('can_reveal_password');
        $limitKey = sprintf('%s|%s', $owner->getId() ?? 0, $email);
        $rateLimit = $this->shareInvitationLimiter->create($limitKey)->consume(1);

        $retry = function (string $type, string $message, array $parameters = []) use ($email, $credentialIds, $canRevealPassword, $successUrl, $retryUrl): RedirectResponse {
            $this->addFlash($type, $this->translator->trans($message, $parameters));
            if ($retryUrl !== null) {
                $this->addFlash(self::ENTERED_FLASH, ['email' => $email, 'credentials' => $credentialIds, 'reveal' => $canRevealPassword]);
            }

            return $this->redirect($retryUrl ?? $successUrl);
        };

        if (!$rateLimit->isAccepted()) {
            return $retry('warning', 'share.flash.too_many');
        }

        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            return $retry('error', 'share.flash.bad_email');
        }

        if ($credentialIds === []) {
            return $retry('error', 'share.new.pick_one');
        }

        $guest = $userRepository->findOneBy(['email' => $email]);

        try {
            $expiresAt = $this->validity->parseExpiry((string) $request->request->get('expires_at', ''));
        } catch (\DomainException $exception) {
            return $retry('error', $exception->getMessage());
        }
        $invitationNeeded = !$guest || in_array('ROLE_GUEST', $guest->getRoles(), true);

        if (!$guest) {
            $guest = new User();
            $guest->setEmail($email);
            $guest->setCompany('');
            $guest->setPassword('');
            $guest->setRoles(['ROLE_GUEST']);
            $guest->setLocale($owner->getLocale());
            $guest->regenerateApiExtensionToken();

        }

        if ($guest === $owner) {
            return $retry('error', 'share.flash.self');
        }

        if ($planLimit !== null) {
            $existingCount = $entityManager->getRepository(SharedAccess::class)->count(['owner' => $owner]);
            $newToCreate = 0;

            foreach ($credentialIds as $credentialId) {
                $credential = $credentialRepository->find($credentialId);

                if (!$credential || $credential->getUser() !== $owner) {
                    continue;
                }

                $exists = $guest->getId() === null ? null : $entityManager->getRepository(SharedAccess::class)->findOneBy([
                    'owner' => $owner,
                    'guest' => $guest,
                    'credential' => $credential,
                ]);

                if (!$exists) {
                    $newToCreate++;
                }
            }

            if (($existingCount + $newToCreate) > $planLimit) {
                $remaining = max(0, $planLimit - $existingCount);

                return $retry('warning', $remaining > 0 ? 'share.flash.limit' : 'share.flash.limit_full', [
                    '%limit%' => $planLimit,
                    '%remaining%' => $remaining,
                ]);
            }
        }

        $entityManager->persist($guest);
        $createdCount = 0;
        $updatedCount = 0;
        $sharedCredentials = [];
        $lentCredentials = [];

        foreach ($credentialIds as $credentialId) {
            $credential = $credentialRepository->find($credentialId);

            if (!$credential || $credential->getUser() !== $owner) {
                continue;
            }
            $lentCredentials[] = $credential;

            $existingAccess = $guest->getId() === null ? null : $entityManager->getRepository(SharedAccess::class)->findOneBy([
                'owner' => $owner,
                'guest' => $guest,
                'credential' => $credential,
            ]);

            if ($existingAccess) {
                $this->validity->apply($existingAccess, $expiresAt);
                $updatedCount++;
                if ($existingAccess->canRevealPassword() !== $canRevealPassword) {
                    $existingAccess->setCanRevealPassword($canRevealPassword);
                }
                continue;
            }

            $sharedAccess = new SharedAccess();
            $sharedAccess->setOwner($owner);
            $sharedAccess->setGuest($guest);
            $sharedAccess->setCredential($credential);
            $sharedAccess->setCreatedAt(new \DateTimeImmutable());
            $sharedAccess->setCanRevealPassword($canRevealPassword);
            $this->validity->apply($sharedAccess, $expiresAt);

            $entityManager->persist($sharedAccess);
            $sharedCredentials[] = $credential;
            $createdCount++;
        }

        if ($createdCount === 0 && $updatedCount === 0) {
            return $retry('info', 'share.flash.nothing');
        }

        $entityManager->flush();
        $invited = false;
        if ($invitationNeeded) {
            try {
                $this->sendGuestInvitationEmail($mailer, $urlGenerator, $guest, $owner, $lentCredentials, $expiresAt ?? new \DateTimeImmutable('+7 days'));
                $invited = true;
            } catch (\Throwable $exception) {
                $logger->warning('Unable to send guest sharing invitation.', ['guest_id' => $guest->getId(), 'exception' => $exception]);
                $this->addFlash('warning', $this->translator->trans('teams.wizard.invitation_warning'));
            }
        }
        if ($createdCount > 0) {
            $notifier->notifyCredentialsShared($guest, $owner, $sharedCredentials);
        }

        $parameters = ['%email%' => $email, '%count%' => $createdCount, '%name%' => ($sharedCredentials[0] ?? null)?->getName()];
        $messageParts = [];
        if ($createdCount > 0) {
            $messageParts[] = $this->translator->trans($createdCount === 1 ? 'share.flash.shared_one' : 'share.flash.shared_many', $parameters);
        }
        if ($updatedCount > 0) {
            $messageParts[] = $this->translator->trans('share.flash.updated', $parameters);
        }
        if ($invited) {
            $messageParts[] = $this->translator->trans('share.flash.invited');
        }
        $this->addFlash('success', implode(' ', $messageParts));

        $isActiveUser = in_array('ROLE_USER', $guest->getRoles(), true)
            && !in_array('ROLE_GUEST', $guest->getRoles(), true);

        if ($isActiveUser && $createdCount > 0) {
            try {
                $mailer->send(
                    $guest->getEmail(),
                    null,
                    'emails/share_notification.html.twig',
                    [
                        'owner' => $owner,
                        'guest' => $guest,
                        'credentials' => $sharedCredentials,
                        'expiresAt' => $expiresAt,
                        'app_url' => $urlGenerator->generate(
                            'shared_access_index',
                            ['view' => 'received'],
                            UrlGeneratorInterface::ABSOLUTE_URL
                        ),
                    ]
                );
            } catch (\Throwable $exception) {
                $logger->warning('Unable to send share notification email.', [
                    'guest_email' => $guest->getEmail(),
                    'owner_id' => $owner->getId(),
                    'exception' => $exception->getMessage(),
                ]);
            }
        }

        return $this->redirect($successUrl);
    }
}
