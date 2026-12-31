<?php

namespace App\Controller\Front;

use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

final class ProductTourController extends AbstractController
{
    #[Route('/app/visite', name: 'app_tour', methods: ['GET'])]
    public function show(Request $request): Response
    {
        return $this->render('tour/index.html.twig', [
            // Coming back from the menu, the tour goes on where it was left.
            'chapter' => min(4, max(1, (int) $request->query->get('etape', '1'))),
        ]);
    }
}
