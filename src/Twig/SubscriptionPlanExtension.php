<?php

namespace App\Twig;

use Symfony\Component\DependencyInjection\Attribute\AutowireServiceClosure;
use App\Entity\User;
use App\Service\StripePlanCatalog;
use App\Service\SubscriptionPlanService;
use Symfony\Contracts\Translation\TranslatorInterface;
use Twig\Extension\AbstractExtension;
use Twig\TwigFunction;

final class SubscriptionPlanExtension extends AbstractExtension
{
    public function __construct(
        private readonly SubscriptionPlanService $plans,
        #[AutowireServiceClosure(StripePlanCatalog::class)] private readonly \Closure $catalog,
        private readonly TranslatorInterface $translator,
    ) {
    }

    public function getFunctions(): array
    {
        return [
            new TwigFunction('plan_has_feature', [$this, 'hasFeature']),
            new TwigFunction('plan_limit', [$this, 'getLimit']),
            new TwigFunction('subscription_plan', [$this->plans, 'getPlan']),
            new TwigFunction('plan_price', [$this, 'getPrice']),
            new TwigFunction('plan_minimum_people', fn () => ($this->catalog)()->getTeamMinimumSeats()),
            new TwigFunction('effective_subscription_plan', [$this, 'getEffectivePlan']),
            new TwigFunction('has_effective_paid_plan', [$this, 'hasEffectivePaidPlan']),
        ];
    }

    public function hasFeature(?User $user, string $feature): bool
    {
        return $user instanceof User && $this->plans->hasFeature($user, $feature);
    }

    public function getLimit(?User $user, string $limit): ?int
    {
        return $user instanceof User ? $this->plans->getLimit($user, $limit) : null;
    }

    /** Monthly price in euros, written the way the current language writes it: "6,99" or "6.99" */
    public function getPrice(string $plan, int $people = 1): string
    {
        $french = str_starts_with($this->translator->getLocale(), 'fr');

        return number_format(($this->catalog)()->getExpectedMonthlyAmount($plan) * $people / 100, 2, $french ? ',' : '.', $french ? "\u{202F}" : ',');
    }

    /** @return array<string, mixed>|null */
    public function getEffectivePlan(?User $user): ?array
    {
        return $user instanceof User ? $this->plans->getPlanForUser($user) : null;
    }

    public function hasEffectivePaidPlan(?User $user): bool
    {
        return ($this->getEffectivePlan($user)['code'] ?? SubscriptionPlanService::PLAN_FREE)
            !== SubscriptionPlanService::PLAN_FREE;
    }
}
