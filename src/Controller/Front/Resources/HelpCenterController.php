<?php

namespace App\Controller\Front\Resources;

use App\Service\HelpCatalog;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

final class HelpCenterController extends AbstractController
{
    public function __construct(private readonly HelpCatalog $catalog)
    {
    }

    #[Route('/help/center', name: 'app_help_center')]
    public function helpCenter(): Response
    {
        return $this->render('help_center/index.html.twig', ['subjects' => $this->catalog->subjects()]);
    }

    #[Route('/help/center/{slug}', name: 'app_help_category')]
    public function helpCategory(string $slug): Response
    {
        return $this->render('help_center/category.html.twig', [
            'slug' => $slug,
            'subject' => $this->catalog->subject($slug) ?? throw $this->createNotFoundException(sprintf('Unknown help subject "%s".', $slug)),
            'subjects' => $this->catalog->subjects(),
        ]);
    }

    #[Route('/help/center/{categorySlug}/{articleSlug}', name: 'app_help_article')]
    public function helpArticle(string $categorySlug, string $articleSlug, Request $request): Response
    {
        // The former address of this guide is still known to search engines.
        if ($articleSlug === 'zero-knowledge-explique') {
            $parameters = $request->query->get('lang') === 'en' ? ['lang' => 'en'] : [];

            return $this->redirectToRoute('app_help_article', ['categorySlug' => 'securite', 'articleSlug' => 'chiffrement-explique'] + $parameters, Response::HTTP_MOVED_PERMANENTLY);
        }

        return $this->render('help_center/article.html.twig', [
            'subject' => $categorySlug,
            'slug' => $articleSlug,
            'guide' => $this->catalog->guide($categorySlug, $articleSlug) ?? throw $this->createNotFoundException(sprintf('Unknown help guide "%s".', $articleSlug)),
            'others' => $this->catalog->subject($categorySlug)['guides'] ?? [],
            'checked_on' => new \DateTimeImmutable(HelpCatalog::CHECKED_ON),
        ]);
    }

    #[Route('/generator', name: 'app_public_generator')]
    public function publicGenerator(): Response
    {
        return $this->render('site/generator.html.twig');
    }
}
