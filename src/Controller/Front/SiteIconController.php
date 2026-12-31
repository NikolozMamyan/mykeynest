<?php

namespace App\Controller\Front;

use App\Service\SiteIcons;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\Asset\Packages;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\RateLimiter\RateLimiterFactory;
use Symfony\Component\Routing\Attribute\Route;

final class SiteIconController extends AbstractController
{
    /** The logos that a page shows as letters for now, because nobody has asked for them yet. */
    #[Route('/app/site-icons', name: 'app_site_icons', methods: ['POST'])]
    public function __invoke(Request $request, SiteIcons $icons, Packages $assets, RateLimiterFactory $siteIconsLimiter): JsonResponse
    {
        if (!$this->isCsrfTokenValid('site_icons', (string) $request->headers->get('X-CSRF-TOKEN'))) {
            return $this->json([], Response::HTTP_FORBIDDEN);
        }
        if (!$siteIconsLimiter->create((string) $this->getUser()?->getUserIdentifier())->consume()->isAccepted()) {
            return $this->json([], Response::HTTP_TOO_MANY_REQUESTS);
        }

        $asked = json_decode($request->getContent(), true)['hosts'] ?? null;
        $asked = array_slice(array_filter(is_array($asked) ? $asked : [], 'is_string'), 0, SiteIcons::MAX_HOSTS);
        $hosts = array_values(array_filter(array_map($icons->host(...), $asked)));

        // Asking the sites takes a few seconds: do not keep this person's other pages waiting.
        if ($request->hasSession() && $request->getSession()->isStarted()) {
            $request->getSession()->save();
        }

        return $this->json(array_map(
            static fn (?array $icon): ?array => $icon === null ? null : ['src' => $assets->getUrl($icon['path']), 'plain' => $icon['plain']],
            $icons->find($hosts),
        ));
    }
}
