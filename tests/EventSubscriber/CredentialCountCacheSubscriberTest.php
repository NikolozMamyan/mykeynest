<?php

namespace App\Tests\EventSubscriber;

use App\EventSubscriber\CredentialCountCacheSubscriber;
use Doctrine\ORM\Events;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;

final class CredentialCountCacheSubscriberTest extends KernelTestCase
{
    /** Without it, the menu and the dashboard keep the old number of passwords for several minutes. */
    public function testItHearsEveryChangeToThePasswords(): void
    {
        $events = self::getContainer()->get('doctrine')->getManager()->getEventManager();

        foreach ([Events::postPersist, Events::postUpdate, Events::postRemove] as $event) {
            self::assertTrue($events->hasListeners($event), $event);
            self::assertNotEmpty(array_filter(
                $events->getListeners($event),
                static fn (object $listener): bool => $listener instanceof CredentialCountCacheSubscriber,
            ), $event);
        }
    }
}
