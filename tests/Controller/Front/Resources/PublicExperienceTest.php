<?php

namespace App\Tests\Controller\Front\Resources;

use App\Form\ResetPasswordRequestFormType;
use App\Service\HelpCatalog;

final class PublicExperienceTest extends PublicPageTestCase
{
    public function testLandingFocusesOnControlledAccessWithoutUnsupportedClaims(): void
    {
        $client = $this->visitor();
        $client->request('GET', '/');

        self::assertResponseIsSuccessful();
        self::assertSelectorTextContains('h1', 'Partagez l’accès.');
        self::assertSelectorTextContains('h1', 'Gardez le mot de passe.');

        $projectDir = self::getContainer()->getParameter('kernel.project_dir');
        $publicCopy = file_get_contents($projectDir.'/translations/site.fr.json');
        foreach (['Sécurité inviolable', 'Essai gratuit 14 jours', 'rapport mensuel', 'interlocuteur nommé'] as $claim) {
            self::assertStringNotContainsStringIgnoringCase($claim, $publicCopy);
        }
    }

    /**
     * @dataProvider publicPageProvider
     */
    public function testPublicPagesUseTheSharedNavigationAndFooter(string $path): void
    {
        $client = $this->visitor();
        $crawler = $client->request('GET', $path);

        self::assertResponseIsSuccessful();
        self::assertSelectorCount(1, 'h1');
        self::assertSelectorExists('nav.landing-nav');
        self::assertSelectorNotExists('.theme-btn');
        self::assertSelectorExists('footer.public-footer');
        self::assertStringNotContainsString(
            'Solution cybersécurité PME',
            $crawler->filter('nav.landing-nav')->text()
        );
        self::assertSame(
            1,
            $crawler->filter('footer.public-footer a[href="/install-app"]')->count(),
            sprintf('The mobile installation entry should appear once in the public footer on "%s".', $path)
        );
        self::assertSame(
            0,
            $crawler->filter('nav.landing-nav a[href="/install-app"]')->count(),
            sprintf('The mobile installation entry must not appear in the public menu on "%s".', $path)
        );
        self::assertSame($path, parse_url((string) $crawler->filter('link[rel="canonical"]')->attr('href'), PHP_URL_PATH));
        self::assertStringNotContainsString('comparatif-password-manager-entreprise', $crawler->html());
    }

    public function testEveryHelpGuideIsWrittenInBothLanguages(): void
    {
        self::bootKernel();
        $translator = self::getContainer()->get('translator');

        foreach ((new HelpCatalog())->subjects() as $subject => $content) {
            foreach (['fr', 'en'] as $locale) {
                self::assertTrue($translator->getCatalogue($locale)->defines("help.t.$subject.t", 'site'), "$subject ($locale)");
                foreach ($content['guides'] as $slug => $guide) {
                    self::assertTrue($translator->getCatalogue($locale)->defines("help.a.$slug.t", 'site'), "$slug ($locale)");
                    self::assertTrue($translator->getCatalogue($locale)->defines("help.a.$slug.{$guide['parts']}.t", 'site'), "$slug, last part ($locale)");
                }
            }
        }
    }

    /**
     * @dataProvider helpGuideActionProvider
     */
    public function testHelpGuidesExposeAWorkingDirectAction(string $path, string $expectedHref): void
    {
        $client = $this->visitor();
        $crawler = $client->request('GET', $path);

        self::assertResponseIsSuccessful();
        self::assertGreaterThan(0, $crawler->filter('main')->filter(sprintf('a[href="%s"]', $expectedHref))->count());
    }

    public function testMobileAndFirefoxGuidesOnlyAdvertiseAvailableInstallations(): void
    {
        $client = $this->visitor();
        foreach (['/help/center/demarrer/application-mobile', '/help/center/extension/installer-extension-firefox'] as $path) {
            $crawler = $client->request('GET', $path);

            self::assertResponseIsSuccessful();
            self::assertCount(0, $crawler->filter('a[href*="apps.apple.com"], a[href*="play.google.com"], a[href*="addons.mozilla.org"]'));
        }
    }

    public function testComparisonNowLeadsToTheSwitchingGuide(): void
    {
        $client = $this->visitor();
        $client->request('GET', '/comparatif-password-manager-entreprise');

        self::assertResponseRedirects('/changer-de-gestionnaire', 301);
    }

    public function testAuditSeoMetadataIsNotRenderedInThePageBody(): void
    {
        $client = $this->visitor();
        $crawler = $client->request('GET', '/audit-cybersecurite-pme');

        self::assertResponseIsSuccessful();
        self::assertSame(1, $crawler->filter('head meta[name="description"]')->count());
        self::assertSame(1, $crawler->filter('head link[rel="canonical"]')->count());
        self::assertStringNotContainsString(
            '/audit-cybersecurite-pmeaudit',
            $crawler->filter('body')->text()
        );
    }

    public function testPasswordResetRequestUsesTheProfessionalLocalizedLayout(): void
    {
        $client = $this->visitor();
        $crawler = $client->request('GET', '/reset-password?lang=fr');

        self::assertResponseIsSuccessful();
        self::assertSelectorExists('main.door .door__card form');
        self::assertSelectorTextContains('h1', 'Mot de passe oublié');
        self::assertSelectorNotExists('[data-controller="support-chat"]');
        self::assertStringNotContainsString('Solution cybersécurité PME', $crawler->filter('header')->text());
    }

    public function testPasswordResetRequestRejectsMalformedEmailAddresses(): void
    {
        self::bootKernel();
        $form = self::getContainer()->get('form.factory')->create(ResetPasswordRequestFormType::class);
        $form->submit(['email' => 'not-an-email']);

        self::assertFalse($form->isValid());
        self::assertGreaterThan(0, $form->get('email')->getErrors(true)->count());
    }

    public function testPasswordResetRequestAcceptsItsSessionCsrfTokenWithoutAReferer(): void
    {
        $client = $this->visitor();
        $crawler = $client->request('GET', '/reset-password?lang=fr');
        $csrfToken = $crawler->filter('#reset_password_request_form__token')->attr('value');

        self::assertNotNull($csrfToken);
        self::assertNotSame('csrf-token', $csrfToken);

        $client->request('POST', '/reset-password', [
            'reset_password_request_form' => [
                // Keep the request away from persistence: this assertion is
                // specifically about CSRF behavior without browser headers.
                'email' => 'not-an-email',
                '_token' => $csrfToken,
            ],
        ], [], [
            'HTTP_REFERER' => '',
            'HTTP_ORIGIN' => '',
        ]);

        self::assertResponseStatusCodeSame(422);
        self::assertStringNotContainsString('jeton CSRF', (string) $client->getResponse()->getContent());
    }

    public static function publicPageProvider(): iterable
    {
        yield 'home' => ['/'];
        yield 'sharing' => ['/partage-mot-de-passe'];
        yield 'extension' => ['/extension-navigateur'];
        yield 'security' => ['/securite'];
        yield 'pricing' => ['/tarifs'];
        yield 'small companies' => ['/gestionnaire-mot-de-passe-entreprise'];
        yield 'agencies' => ['/gestionnaire-mot-de-passe-agence'];
        yield 'switching' => ['/changer-de-gestionnaire'];
        yield 'generator' => ['/generator'];
        yield 'passphrase' => ['/generateur-phrase-de-passe'];
        yield 'tester' => ['/tester-mot-de-passe'];
        yield 'check' => ['/audit-cybersecurite-pme'];
        yield 'plan' => ['/solution-cybersecurite-pme'];
        yield 'help center' => ['/help/center'];
        yield 'contact' => ['/contact'];
        yield 'privacy' => ['/privacy'];
    }

    public static function helpGuideActionProvider(): iterable
    {
        yield 'account creation' => ['/help/center/demarrer/creer-son-compte', '/register'];
        yield 'mobile install' => ['/help/center/demarrer/application-mobile', '/install-app'];
        yield 'password generator' => ['/help/center/generateur/utiliser-le-generateur', '/generator'];
        yield 'subscription' => ['/help/center/abonnement/annuler-abonnement', '/app/subscription'];
    }
}
