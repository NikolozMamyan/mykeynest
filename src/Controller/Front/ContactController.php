<?php

namespace App\Controller\Front;

use App\Service\MailerService;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\RateLimiter\RateLimiterFactory;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Contracts\Translation\TranslatorInterface;

final class ContactController extends AbstractController
{
    private const REASONS = [
        'demo' => 'Demande de démo',
        'quote' => 'Demande de devis',
        'support' => 'Support',
        'billing' => 'Facturation',
        'bug' => 'Bug',
        'partnership' => 'Partenariat',
        'other' => 'Autre',
    ];

    public function __construct(
        private RateLimiterFactory $contactFormLimiter,
        private MailerService $mailer,
        private TranslatorInterface $translator,
    ) {
    }

    #[Route('/contact/send', name: 'contact_send', methods: ['POST'])]
    public function send(Request $request): Response
    {
        $error = $this->deliver($request);

        if ($request->getPreferredFormat() === 'json') {
            return $error === null
                ? $this->json(['sent' => true])
                : $this->json(['error' => $this->translator->trans($error)], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $this->addFlash($error === null ? 'success' : 'error', $error ?? 'landing.contact.sent');

        return $this->redirectToRoute('site_contact', $request->query->get('lang') === 'en' ? ['lang' => 'en'] : []);
    }

    /** Sends the message, or says why it cannot (a translation key). */
    private function deliver(Request $request): ?string
    {
        $name = trim((string) $request->request->get('name', ''));
        $email = trim((string) $request->request->get('email', ''));
        $reason = trim((string) $request->request->get('reason', ''));
        $message = trim((string) $request->request->get('message', ''));

        $key = ($request->getClientIp() ?? 'unknown').'|'.mb_strtolower($email);
        if (!$this->contactFormLimiter->create($key)->consume()->isAccepted()) {
            return 'landing.contact.too_many';
        }

        if ($name === '' || $email === '' || $reason === '' || $message === '') {
            return 'landing.contact.missing';
        }

        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            return 'landing.contact.bad_email';
        }

        $reasonLabel = self::REASONS[$reason] ?? self::REASONS['other'];
        $this->mailer->send(
            'contact@key-nest.com',
            'Nouveau message de contact - '.$reasonLabel,
            'emails/contact.html.twig',
            [
                'name' => $name,
                'userEmail' => $email,
                'reason' => $reason,
                'reasonLabel' => $reasonLabel,
                'message' => $message,
            ],
            $email
        );

        return null;
    }
}
