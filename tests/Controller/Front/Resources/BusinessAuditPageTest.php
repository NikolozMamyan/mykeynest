<?php

namespace App\Tests\Controller\Front\Resources;

final class BusinessAuditPageTest extends PublicPageTestCase
{
    public function testAuditPageExposesStableSeoMetadata(): void
    {
        $client = $this->visitor();
        $crawler = $client->request('GET', '/audit-cybersecurite-pme');

        self::assertResponseIsSuccessful();
        self::assertSame(
            '/audit-cybersecurite-pme',
            parse_url((string) $crawler->filter('link[rel="canonical"]')->attr('href'), PHP_URL_PATH)
        );
        self::assertSame(
            'index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1',
            $crawler->filter('meta[name="robots"]')->attr('content')
        );

        $types = [];
        foreach ($crawler->filter('script[type="application/ld+json"]') as $script) {
            $schema = json_decode($script->textContent, true, 512, JSON_THROW_ON_ERROR);
            array_push($types, ...array_column($schema['@graph'] ?? [$schema], '@type'));
        }

        foreach (['Organization', 'WebPage', 'BreadcrumbList', 'Service', 'FAQPage'] as $type) {
            self::assertContains($type, $types);
        }
    }
}
