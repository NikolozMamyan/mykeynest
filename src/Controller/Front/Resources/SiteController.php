<?php

namespace App\Controller\Front\Resources;

use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

/** The pages that present MYKEYNEST, and the free tools. */
final class SiteController extends AbstractController
{
    #[Route('/partage-mot-de-passe', name: 'site_share', methods: ['GET'])]
    public function share(): Response
    {
        return $this->render('site/share.html.twig');
    }

    #[Route('/extension-navigateur', name: 'site_extension', methods: ['GET'])]
    public function extension(#[Autowire('%env(EXTENSION_WEBSTORE_URL)%')] string $store): Response
    {
        return $this->render('site/extension.html.twig', ['store' => $store]);
    }

    #[Route('/tarifs', name: 'site_pricing', methods: ['GET'])]
    public function pricing(): Response
    {
        return $this->render('site/pricing.html.twig');
    }

    #[Route('/gestionnaire-mot-de-passe-agence', name: 'site_agencies', methods: ['GET'])]
    public function agencies(): Response
    {
        return $this->render('site/agencies.html.twig');
    }

    #[Route('/changer-de-gestionnaire', name: 'site_switch', methods: ['GET'])]
    public function switch(): Response
    {
        return $this->render('site/switch.html.twig');
    }

    #[Route('/generateur-phrase-de-passe', name: 'site_passphrase', methods: ['GET'])]
    public function passphrase(): Response
    {
        return $this->render('site/passphrase.html.twig');
    }

    #[Route('/tester-mot-de-passe', name: 'site_tester', methods: ['GET'])]
    public function tester(): Response
    {
        return $this->render('site/tester.html.twig');
    }

    #[Route('/contact', name: 'site_contact', methods: ['GET'])]
    public function contact(): Response
    {
        return $this->render('site/contact.html.twig');
    }
}
