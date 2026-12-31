<?php

namespace App\Controller\Front\Resources;

use App\Repository\ArticleRepository;
use App\Service\HelpCatalog;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Routing\Generator\UrlGeneratorInterface;

final class SitemapController extends AbstractController
{
    private const PAGES = [
        'app_landing',
        'site_share', 'site_extension', 'app_security', 'site_pricing',
        'business_password_manager', 'site_agencies', 'site_switch',
        'app_public_generator', 'site_passphrase', 'site_tester', 'business_audit', 'business_solution',
        'site_contact', 'app_install_app',
        'legal_mentions', 'legal_privacy',
    ];

    /** These two are only written in French. */
    private const FRENCH_PAGES = ['legal_cgu', 'legal_cgv'];

    #[Route('/.well-known/{name}.txt', name: 'app_llms_alias', requirements: ['name' => 'llms|llms-full'], methods: ['GET'])]
    public function llms(string $name): Response
    {
        $response = new Response(
            file_get_contents($this->getParameter('kernel.project_dir').'/public/'.$name.'.txt'),
            200,
            ['Content-Type' => 'text/plain; charset=UTF-8'],
        );
        $response->setPublic()->setMaxAge(3600);

        return $response;
    }

    /** A date is given only where it is true: search engines ignore it otherwise, along with priorities and frequencies. */
    #[Route('/sitemap.xml', name: 'sitemap', methods: ['GET'])]
    public function sitemap(ArticleRepository $articles, HelpCatalog $help): Response
    {
        $urls = [];
        $add = function (string $route, array $params = [], ?\DateTimeInterface $lastmod = null) use (&$urls): void {
            $urls[] = ['loc' => $this->generateUrl($route, $params, UrlGeneratorInterface::ABSOLUTE_URL), 'lastmod' => $lastmod];
        };
        $addBoth = static function (string $route, array $params = [], ?\DateTimeInterface $lastmod = null) use ($add): void {
            $add($route, $params, $lastmod);
            $add($route, $params + ['lang' => 'en'], $lastmod);
        };

        foreach (self::PAGES as $route) {
            $addBoth($route);
        }
        foreach (self::FRENCH_PAGES as $route) {
            $add($route);
        }

        $checked = new \DateTimeImmutable(HelpCatalog::CHECKED_ON);
        $addBoth('app_help_center', [], $checked);
        foreach ($help->subjects() as $subject => $content) {
            $addBoth('app_help_category', ['slug' => $subject], $checked);
            foreach (array_keys($content['guides']) as $guide) {
                $addBoth('app_help_article', ['categorySlug' => $subject, 'articleSlug' => $guide], $checked);
            }
        }

        $published = $articles->findAllForSitemap();
        $dates = array_map(static fn ($article) => $article->getUpdatedAt() ?? $article->getPublishedAt(), $published);
        foreach (['fr', 'en'] as $locale) {
            $add('blog_index', ['_locale' => $locale], $dates ? max($dates) : null);
        }
        foreach ($published as $i => $article) {
            $add('blog_article_show', ['_locale' => 'fr', 'slug' => $article->getSlugFr()], $dates[$i]);
            $add('blog_article_show', ['_locale' => 'en', 'slug' => $article->getSlugEn()], $dates[$i]);
        }

        return new Response(
            $this->renderView('sitemap/sitemap.xml.twig', ['urls' => $urls]),
            200,
            ['Content-Type' => 'application/xml; charset=UTF-8'],
        );
    }
}
