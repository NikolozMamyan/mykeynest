<?php

namespace App\Controller\Api;

use App\Service\ExtensionInstallationChallengeManager;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

final class ExtensionInstallationChallengeController extends AbstractController
{
    #[Route('/api/extension-installation-challenge/{token}/approve', name: 'api_extension_installation_challenge_approve', methods: ['GET', 'POST'])]
    public function approve(
        Request $request,
        string $token,
        ExtensionInstallationChallengeManager $challengeManager
    ): Response {
        $challenge = $challengeManager->findValidByPlainToken($token);

        if (!$challenge) {
            return $this->render('security/extension_answer.html.twig', ['state' => 'expired'], new Response(status: 400));
        }

        if ($request->isMethod(Request::METHOD_GET)) {
            return $this->render('security/challenge_action_confirm.html.twig', [
                'kind' => 'extension_approve',
                'csrfTokenId' => 'extension_installation_approve_' . $token,
                'autoSubmit' => true,
            ]);
        }

        if (!$this->isCsrfTokenValid('extension_installation_approve_' . $token, (string) $request->request->get('_token'))) {
            throw $this->createAccessDeniedException('CSRF token invalide.');
        }

        $challengeManager->approve($challenge);

        return $this->render('security/extension_answer.html.twig', ['state' => 'approved']);
    }

    #[Route('/api/extension-installation-challenge/{token}/reject', name: 'api_extension_installation_challenge_reject', methods: ['GET', 'POST'])]
    public function reject(
        Request $request,
        string $token,
        ExtensionInstallationChallengeManager $challengeManager
    ): Response {
        $challenge = $challengeManager->findValidByPlainToken($token);

        if (!$challenge) {
            return $this->render('security/extension_answer.html.twig', ['state' => 'expired'], new Response(status: 400));
        }

        if ($request->isMethod(Request::METHOD_GET)) {
            return $this->render('security/challenge_action_confirm.html.twig', [
                'kind' => 'extension_reject',
                'csrfTokenId' => 'extension_installation_reject_' . $token,
                'autoSubmit' => true,
            ]);
        }

        if (!$this->isCsrfTokenValid('extension_installation_reject_' . $token, (string) $request->request->get('_token'))) {
            throw $this->createAccessDeniedException('CSRF token invalide.');
        }

        $challengeManager->reject($challenge);

        return $this->render('security/extension_answer.html.twig', ['state' => 'rejected']);
    }
}
