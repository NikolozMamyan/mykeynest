<?php

namespace App\Controller\Front\Resources;

use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

final class BusinessController extends AbstractController
{
    #[Route('/solution-cybersecurite-pme', name: 'business_solution')]
    public function solution(): Response
    {
        return $this->render('site/plan.html.twig');
    }

    // The comparison page became the guide to switch from another tool.
    #[Route('/comparatif-password-manager-entreprise', name: 'business_comparatif')]
    public function comparatif(Request $request): Response
    {
        $parameters = $request->query->get('lang') === 'en' ? ['lang' => 'en'] : [];

        return $this->redirectToRoute('site_switch', $parameters, Response::HTTP_MOVED_PERMANENTLY);
    }

    #[Route('/audit-cybersecurite-pme', name: 'business_audit')]
    public function audit(): Response
    {
        return $this->render('site/check.html.twig');
    }

    #[Route('/gestionnaire-mot-de-passe-entreprise', name: 'business_password_manager')]
    public function passwordManager(): Response
    {
        return $this->render('site/teams.html.twig');
    }
}
