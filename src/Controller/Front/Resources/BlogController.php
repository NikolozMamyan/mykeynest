<?php

namespace App\Controller\Front\Resources;

use App\Entity\Article;
use App\Repository\ArticleRepository;
use App\Service\BlogMedia;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Generator\UrlGeneratorInterface;

final class BlogController extends AbstractController
{

public function index(
    Request $request,
    ArticleRepository $repo
): Response {
    $locale = $request->getLocale(); // fr|en

    $page = max(1, (int) $request->query->get('page', 1));
    $perPage = 10;

    $pagination = $repo->findPaginated($page, $perPage);
    if ($page > $pagination['pages']) {
        throw $this->createNotFoundException();
    }
    $readingMinutes = [];
    foreach ($pagination['items'] as $article) {
        $content = $locale === 'fr' ? $article->getContentFr() : $article->getContentEn();
        $readingMinutes[$article->getId()] = $this->calculateReadingMinutes($content);
    }

    // Canonical / alternates pour la page index blog
    $urlFr = $this->generateUrl('blog_index', ['_locale' => 'fr'], UrlGeneratorInterface::ABSOLUTE_URL);
    $urlEn = $this->generateUrl('blog_index', ['_locale' => 'en'], UrlGeneratorInterface::ABSOLUTE_URL);

    // Canonical doit inclure le param page si > 1
    $canonicalBase = $locale === 'fr' ? $urlFr : $urlEn;
    $canonical = $page > 1 ? ($canonicalBase . '?page=' . $page) : $canonicalBase;

    return $this->render('blog/index.html.twig', [
        'vm' => [
            'url_fr' => $page > 1 ? ($urlFr . '?page=' . $page) : $urlFr,
            'url_en' => $page > 1 ? ($urlEn . '?page=' . $page) : $urlEn,
            'canonical' => $canonical,
            'page' => $pagination['page'],
            'pages' => $pagination['pages'],
            'total' => $pagination['total'],
            'perPage' => $pagination['perPage'],
            'readingMinutes' => $readingMinutes,
        ],
        'articles' => $pagination['items'],
    ]);
}

    public function show(
        Request $request,
        ArticleRepository $repo,
        BlogMedia $media,
        string $slug
    ): Response {
        $locale = $request->getLocale(); // fr|en

        $article = $repo->findOneBySlugAndLocale($slug, $locale);
        if (!$article) {
            throw $this->createNotFoundException();
        }

        // Alternate URLs (ABSOLUTE)
        $urlFr = $this->generateUrl('blog_article_show', [
            '_locale' => 'fr',
            'slug' => $article->getSlugFr(),
        ], UrlGeneratorInterface::ABSOLUTE_URL);

        $urlEn = $this->generateUrl('blog_article_show', [
            '_locale' => 'en',
            'slug' => $article->getSlugEn(),
        ], UrlGeneratorInterface::ABSOLUTE_URL);

        $canonical = $locale === 'fr' ? $urlFr : $urlEn;
        $content = $locale === 'fr' ? $article->getContentFr() : $article->getContentEn();

        $vm = [
            'url_fr' => $urlFr,
            'url_en' => $urlEn,
            'canonical' => $canonical,
            'seoTitle' => $locale === 'fr' ? $article->getSeoTitleFr() : $article->getSeoTitleEn(),
            'metaDesc' => $locale === 'fr' ? $article->getMetaDescFr() : $article->getMetaDescEn(),
            'h1' => $locale === 'fr' ? $article->getH1Fr() : $article->getH1En(),
            'article' => $media->article($content),
            'readingMinutes' => $this->calculateReadingMinutes($content),
            'coverImage' => $article->getCoverImage(),
            'cover' => $article->getCoverImage() ? $media->image('/uploads/blog/'.$article->getCoverImage()) : null,
            'coverAlt' => $article->getCoverAlt($locale),
            'publishedAt' => $article->getPublishedAt(),
            'updatedAt' => $article->getUpdatedAt(),
        ];

        $others = array_filter($repo->findPaginated(1, 3)['items'], static fn (Article $other): bool => $other !== $article);

        return $this->render('blog/article_show.html.twig', [
            'vm' => $vm,
            'others' => array_slice($others, 0, 2),
        ]);
    }

    private function calculateReadingMinutes(string $html): int
    {
        $text = trim(strip_tags(html_entity_decode($html, ENT_QUOTES | ENT_HTML5, 'UTF-8')));
        $words = preg_split('/\s+/u', $text, -1, PREG_SPLIT_NO_EMPTY);

        return max(1, (int) ceil(count($words ?: []) / 220));
    }
}
