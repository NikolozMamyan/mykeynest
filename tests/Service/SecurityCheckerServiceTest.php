<?php

namespace App\Tests\Service;

use App\Service\SecurityCheckerService;
use PHPUnit\Framework\TestCase;

final class SecurityCheckerServiceTest extends TestCase
{
    /** @dataProvider vaults */
    public function testTheScoreIsThePartOfThePasswordsWithNothingToChange(int $score, array $counts): void
    {
        $checker = (new \ReflectionClass(SecurityCheckerService::class))->newInstanceWithoutConstructor();
        $lists = array_map(static fn (int $count): array => array_fill(0, $count, []), $counts + ['weak' => 0, 'reused' => 0, 'unreadable' => 0, 'old' => 0, 'good' => 0]);

        self::assertSame($score, $checker->scoreOf($lists));
    }

    public static function vaults(): iterable
    {
        yield 'empty' => [0, []];
        yield 'nothing to change' => [100, ['good' => 9, 'old' => 3]];
        yield 'four of sixteen to change' => [75, ['weak' => 1, 'reused' => 3, 'old' => 1, 'good' => 11]];
        yield 'one left never shows 100' => [99, ['weak' => 1, 'good' => 299]];
        yield 'an unreadable one counts' => [50, ['unreadable' => 1, 'good' => 1]];
    }
}
