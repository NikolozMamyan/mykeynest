<?php

namespace App\Tests\Controller\Front\Resources;

use App\Entity\Article;
use App\Repository\ArticleRepository;

final class SitemapTest extends PublicPageTestCase
{
    public function testSitemapOnlyListsPagesThatExistAndCanBeIndexed(): void
    {
        $article = (new Article())->setSlugFr('un-article')->setSlugEn('an-article')
            ->setPublishedAt(new \DateTimeImmutable('2026-09-10'))->setUpdatedAt(new \DateTimeImmutable('2026-10-26'));
        $articles = $this->createMock(ArticleRepository::class);
        $articles->method('findAllForSitemap')->willReturn([$article]);

        $client = $this->visitor('');
        self::getContainer()->set(ArticleRepository::class, $articles);
        $client->request('GET', '/sitemap.xml');

        self::assertResponseIsSuccessful();
        $xml = simplexml_load_string((string) $client->getResponse()->getContent());
        $dates = [];
        foreach ($xml->url as $url) {
            $dates[(string) $url->loc] = (string) $url->lastmod;
        }

        self::assertSame(count($xml->url), count($dates), 'An address is listed twice.');
        self::assertStringStartsWith('2026-10-26', $dates['http://localhost/fr/blog/un-article']);
        self::assertStringStartsWith('2026-10-26', $dates['http://localhost/en/blog']);
        self::assertArrayHasKey('http://localhost/tarifs?lang=en', $dates);
        self::assertArrayNotHasKey('http://localhost/cgu?lang=en', $dates);
        self::assertArrayNotHasKey('http://localhost/comparatif-password-manager-entreprise', $dates);

        foreach (array_keys($dates) as $address) {
            if (str_contains($address, '/blog')) {
                continue;
            }
            $client->getCookieJar()->clear(); // like a search engine, which keeps nothing between two pages
            $crawler = $client->request('GET', $address, server: ['HTTP_ACCEPT_LANGUAGE' => '']);
            self::assertResponseIsSuccessful($address);
            self::assertSame($address, $crawler->filter('link[rel="canonical"]')->attr('href'));
            self::assertStringStartsWith('index,follow', $crawler->filter('meta[name="robots"]')->attr('content'), $address);
            self::assertSame(str_ends_with($address, '?lang=en') ? 'en' : 'fr', $crawler->filter('html')->attr('lang'), $address);
        }
    }
}
