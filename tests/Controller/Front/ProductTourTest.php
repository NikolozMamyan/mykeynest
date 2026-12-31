<?php

namespace App\Tests\Controller\Front;

use App\Controller\Front\ProductTourController;
use App\Entity\User;
use App\Service\SubscriptionPlanService;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;
use Symfony\Component\DomCrawler\Crawler;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\RequestStack;
use Symfony\Component\HttpFoundation\Session\Session;
use Symfony\Component\HttpFoundation\Session\Storage\MockArraySessionStorage;
use Symfony\Component\Security\Core\Authentication\Token\Storage\TokenStorageInterface;
use Symfony\Component\Security\Core\Authentication\Token\UsernamePasswordToken;

final class ProductTourTest extends KernelTestCase
{
    /** @dataProvider chapters */
    public function testTheTourOpensAtTheChapterAskedFor(string $query, string $chapter): void
    {
        self::bootKernel();
        $container = self::getContainer();
        $user = (new User())->setEmail('visite@example.invalid');
        $container->get(TokenStorageInterface::class)->setToken(new UsernamePasswordToken($user, 'main', $user->getRoles()));
        $request = Request::create('/app/visite'.$query);
        $request->attributes->set('_route', 'app_tour');
        $request->setLocale('fr');
        $request->setSession(new Session(new MockArraySessionStorage()));
        $container->get(RequestStack::class)->push($request);
        (new \ReflectionProperty(SubscriptionPlanService::class, 'resolvedPlans'))->setValue($container->get(SubscriptionPlanService::class), [
            SubscriptionPlanService::PLAN_FREE => ['code' => SubscriptionPlanService::PLAN_FREE, 'label' => 'Free', 'limits' => [], 'features' => [], 'editable' => true, 'updatedAt' => null],
        ]);
        $controller = $container->get(ProductTourController::class);

        $page = new Crawler($controller->show($request)->getContent());

        self::assertSame($chapter, $page->filter('.tour')->attr('data-play-chapter-value'));
        self::assertSame($chapter, $page->filter('.tour__words [data-chapter]:not([hidden])')->attr('data-chapter'));
        self::assertCount(4, $page->filter('.tour__steps button'));
        self::assertSame('/api/product-guide', $page->filter('.tour')->attr('data-tour-endpoint-value'));
        foreach (json_decode($page->filter('.tour')->attr('data-tour-menu-value'), true, 512, JSON_THROW_ON_ERROR) as $place) {
            self::assertGreaterThan(0, $page->filter(sprintf('.sidebar [data-guide-nav="%s"]', $place))->count(), $place.' is not in the menu.');
        }
    }

    public static function chapters(): array
    {
        return [['', '1'], ['?etape=3', '3'], ['?etape=9', '4'], ['?etape=non', '1']];
    }
}
