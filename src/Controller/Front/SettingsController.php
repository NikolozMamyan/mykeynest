<?php

namespace App\Controller\Front;

use App\Form\UserType;
use App\Form\AvatarType;
use App\Form\PreferencesType;
use App\Form\ResetPasswordRequestFormType;
use App\Service\EmailTwoFactorPolicy;
use App\Service\GoogleOAuthService;
use App\Service\SubscriptionPlanService;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Filesystem\Filesystem;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\File\Exception\FileException;
use Symfony\Contracts\Translation\TranslatorInterface;

final class SettingsController extends AbstractController
{
    #[Route('/app/settings', name: 'app_settings')]
    public function index(
        Request $request,
        EntityManagerInterface $em,
        Filesystem $filesystem,
        SubscriptionPlanService $subscriptionPlans,
        EmailTwoFactorPolicy $emailTwoFactorPolicy
    ): Response {
        $this->denyAccessUnlessGranted('IS_AUTHENTICATED_FULLY');

        /** @var \App\Entity\User $user */
        $user = $this->getUser();

        // 🔹 on garde l’ancien avatar AVANT traitement
        $oldAvatar = $user->getAvatar();

        $form = $this->createForm(AvatarType::class, $user);
        $form->handleRequest($request);

        if ($form->isSubmitted() && $form->isValid()) {

            $avatarFile = $form->get('avatar')->getData();

            if ($avatarFile) {
                $newFilename = uniqid('avatar_', true).'.'.$avatarFile->guessExtension();

                try {
                    $avatarFile->move(
                        $this->getParameter('uploads_avatar'),
                        $newFilename
                    );
                } catch (FileException $e) {
                    $this->addFlash('error', 'settings.photo.failed');
                    return $this->redirectToRoute('app_settings');
                }

                // 🔹 suppression de l’ancien fichier si existant
                if ($oldAvatar) {
                    $oldAvatarPath = $this->getParameter('uploads_avatar').'/'.$oldAvatar;

                    if ($filesystem->exists($oldAvatarPath)) {
                        $filesystem->remove($oldAvatarPath);
                    }
                }

                // 🔹 update BDD
                $user->setAvatar($newFilename);
            }

            $em->flush();

            $this->addFlash('success', 'settings.photo.saved');
            return $this->redirectToRoute('app_settings');
        }

        if ($form->isSubmitted() && !$form->isValid()) {
            foreach ($form->getErrors(true) as $error) {
                $this->addFlash('error', $error->getMessage());
                break;
            }
        }

        return $this->render('settings/index.html.twig', [
            'form' => $form,
            'plan' => $subscriptionPlans->getPlanForUser($user),
            'twoFactorAvailable' => $emailTwoFactorPolicy->isAvailableFor($user),
            'twoFactorEnabled' => $emailTwoFactorPolicy->isEnabledFor($user),
        ]);
    }

    #[Route('/app/settings/profile', name: 'app_user_profile')]
    public function profile(Request $request, EntityManagerInterface $em): Response
    {
        $user = $this->getUser();

        if (!$user) {
            throw $this->createAccessDeniedException();
        }

        $form = $this->createForm(UserType::class, $user);
        $form->handleRequest($request);

        if ($form->isSubmitted() && $form->isValid()) {
            $em->flush();
            $this->addFlash('success', 'settings.profile.saved');

            return $this->redirectToRoute('app_user_profile');
        }

        return $this->render('settings/profile.html.twig', [
            'form' => $form,
        ]);
    }

    /** Uses the "forgotten password" link by email, so nothing here changes the password itself. */
    #[Route('/app/settings/password', name: 'app_user_password', methods: ['GET'])]
    public function password(): Response
    {
        $this->denyAccessUnlessGranted('IS_AUTHENTICATED_FULLY');

        $form = $this->createForm(ResetPasswordRequestFormType::class, ['email' => $this->getUser()->getUserIdentifier()], [
            'action' => $this->generateUrl('app_forgot_password_request'),
        ]);

        return $this->render('settings/password.html.twig', ['form' => $form->createView()]);
    }

#[Route('/app/settings/preferences', name: 'app_user_preferences')]
public function preferences(
    Request $request,
    EntityManagerInterface $em,
    EmailTwoFactorPolicy $emailTwoFactorPolicy,
    GoogleOAuthService $google,
    TranslatorInterface $translator,
): Response
{
    $user = $this->getUser();

    if (!$user) {
        throw $this->createAccessDeniedException();
    }

    $emailTwoFactorAvailable = $emailTwoFactorPolicy->isAvailableFor($user);
    $form = $this->createForm(PreferencesType::class, $user, [
        'email_two_factor_available' => $emailTwoFactorAvailable,
    ]);
    $form->handleRequest($request);

    if ($form->isSubmitted() && $form->isValid()) {
        $em->flush();
        

        $request->getSession()->set('_locale', $user->getLocale());

        if ($request->isXmlHttpRequest()) {
            return $this->json(['message' => $translator->trans('settings.preferences.saved')]);
        }

        $this->addFlash('success', 'settings.preferences.saved');

        return $this->redirectToRoute('app_user_preferences', ['lang' => $user->getLocale()]);
    }

    return $this->render('settings/preferences.html.twig', [
        'form' => $form,
        'emailTwoFactorAvailable' => $emailTwoFactorAvailable,
        'googleAuthEnabled' => $google->isConfigured(),
    ]);
}

#[Route('/app/settings/subscription/manage', name: 'app_user_subscription_manage')]
    public function subscriptionManage(Request $request, EntityManagerInterface $em): Response
    {
        $user = $this->getUser();

    if (!$user) {
        throw $this->createAccessDeniedException();
    }

    if ($user->hasActiveSubscription()) {
        return $this->redirectToRoute('app_subscription_portal');
    }

    return $this->redirectToRoute('app_subscription');
    }
}
