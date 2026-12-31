<?php

namespace App\Tests\Controller\Front\Resources;

final class BusinessInternalLinksTest extends PublicPageTestCase
{
    /**
     * @dataProvider pageProvider
     */
    public function testPublicPagesLeadToTheirNextPages(string $path, array $expectedHrefs): void
    {
        $client = $this->visitor();
        $crawler = $client->request('GET', $path);

        self::assertResponseIsSuccessful();
        self::assertSelectorExists('#next-title');
        self::assertSame($expectedHrefs, $crawler->filter('section.next a')->extract(['href']));

        foreach ($expectedHrefs as $href) {
            $client->request('GET', $href);
            self::assertResponseIsSuccessful($href);
        }
    }

    public function testEnglishPagesKeepEnglishLinks(): void
    {
        $client = $this->visitor('en');
        $crawler = $client->request('GET', '/gestionnaire-mot-de-passe-entreprise?lang=en');

        foreach ($crawler->filter('section.next a')->extract(['href']) as $href) {
            self::assertStringEndsWith('?lang=en', $href);
        }
    }

    public static function pageProvider(): iterable
    {
        yield 'small companies' => ['/gestionnaire-mot-de-passe-entreprise', ['/partage-mot-de-passe', '/changer-de-gestionnaire', '/solution-cybersecurite-pme']];
        yield 'thirty-day plan' => ['/solution-cybersecurite-pme', ['/audit-cybersecurite-pme', '/gestionnaire-mot-de-passe-entreprise', '/generator']];
        yield 'ten-question check' => ['/audit-cybersecurite-pme', ['/solution-cybersecurite-pme', '/gestionnaire-mot-de-passe-entreprise', '/tester-mot-de-passe']];
        yield 'switching' => ['/changer-de-gestionnaire', ['/extension-navigateur', '/securite', '/partage-mot-de-passe']];
    }
}
