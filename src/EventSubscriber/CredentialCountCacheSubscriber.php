<?php

namespace App\EventSubscriber;

use App\Entity\Credential;
use App\Service\CredentialCountProvider;
use App\Service\DashboardInsights;
use Doctrine\Common\EventSubscriber;
use Doctrine\ORM\Event\PostPersistEventArgs;
use Doctrine\ORM\Event\PostRemoveEventArgs;
use Doctrine\ORM\Event\PostUpdateEventArgs;
use Doctrine\ORM\Events;
use Symfony\Contracts\Cache\CacheInterface;

/** Keeps the cached password count and security report in step with the passwords. */
final class CredentialCountCacheSubscriber implements EventSubscriber
{
    public function __construct(
        private readonly CredentialCountProvider $credentialCounts,
        private readonly CacheInterface $cache,
    ) {
    }

    public function getSubscribedEvents(): array
    {
        return [Events::postPersist, Events::postUpdate, Events::postRemove];
    }

    public function postPersist(PostPersistEventArgs $event): void
    {
        $this->invalidate($event->getObject());
    }

    public function postUpdate(PostUpdateEventArgs $event): void
    {
        $this->invalidate($event->getObject());
    }

    public function postRemove(PostRemoveEventArgs $event): void
    {
        $this->invalidate($event->getObject());
    }

    private function invalidate(object $entity): void
    {
        if ($entity instanceof Credential && $entity->getUser() !== null) {
            $this->credentialCounts->invalidateForUser($entity->getUser());
            $this->cache->delete(DashboardInsights::reportCacheKey($entity->getUser()->getId()));
        }
    }
}
