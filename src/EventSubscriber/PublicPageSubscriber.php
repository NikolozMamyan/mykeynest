<?php

namespace App\EventSubscriber;

use Symfony\Component\EventDispatcher\EventSubscriberInterface;
use Symfony\Component\HttpFoundation\RedirectResponse;
use Symfony\Component\HttpKernel\Event\RequestEvent;
use Symfony\Component\HttpKernel\Event\ResponseEvent;
use Symfony\Component\HttpKernel\KernelEvents;

final class PublicPageSubscriber implements EventSubscriberInterface
{
    public const ROUTES = [
        'app_landing', 'site_share', 'site_extension', 'app_security', 'site_pricing',
        'business_password_manager', 'site_agencies', 'site_switch',
        'app_install_app', 'app_public_generator', 'site_passphrase', 'site_tester', 'business_audit', 'business_solution',
        'app_help_center', 'app_help_category', 'app_help_article', 'blog_index', 'blog_article_show', 'site_contact',
        'legal_mentions', 'legal_privacy', 'legal_cgu', 'legal_cgv', 'sitemap',
    ];

    public static function getSubscribedEvents(): array
    {
        return [
            KernelEvents::REQUEST => ['redirectCanonicalHost', 36],
            KernelEvents::RESPONSE => ['cacheAnonymousPages', -1100],
        ];
    }

    public function redirectCanonicalHost(RequestEvent $event): void
    {
        if (!$event->isMainRequest() || $event->getRequest()->getHost() !== 'www.key-nest.com') {
            return;
        }

        $request = $event->getRequest();
        $event->setResponse(new RedirectResponse(
            'https://key-nest.com'.$request->getRequestUri(),
            $request->isMethodSafe() ? 301 : 308,
        ));
    }

    public function cacheAnonymousPages(ResponseEvent $event): void
    {
        if (!$event->isMainRequest()) {
            return;
        }

        $request = $event->getRequest();
        $response = $event->getResponse();
        if (!in_array($request->attributes->get('_route'), self::ROUTES, true)) {
            return;
        }

        $response->setVary(['Cookie', 'Authorization', 'Accept-Language'], false);
        if (!$request->isMethodSafe() || !$response->isOk() || $request->cookies->count() > 0
            || $request->headers->has('Authorization') || $response->headers->getCookies()
            || ($request->hasSession() && $request->getSession()->isStarted())) {
            $response->setPrivate();

            return;
        }

        $response->setPublic();
        $response->setMaxAge(300);
        $response->setSharedMaxAge(300);
    }
}
