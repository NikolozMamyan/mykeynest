<?php

namespace App\Tests\Controller\Front\Resources;

use App\Repository\SubscriptionPlanConfigurationRepository;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

abstract class PublicPageTestCase extends WebTestCase
{
    /** Someone reading the public pages. Plans keep their default limits, so no database is needed. */
    protected function visitor(string $languages = 'fr'): KernelBrowser
    {
        $client = static::createClient([], ['HTTP_ACCEPT_LANGUAGE' => $languages]);
        $client->disableReboot();
        self::getContainer()->set(SubscriptionPlanConfigurationRepository::class, $this->createStub(SubscriptionPlanConfigurationRepository::class));

        return $client;
    }
}
