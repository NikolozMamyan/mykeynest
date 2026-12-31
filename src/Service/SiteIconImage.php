<?php

namespace App\Service;

/**
 * Turns the icon of a website into a picture that fills a cell of the nest: the
 * colour of the icon runs to the edges, or white (dark for a pale logo) goes behind it.
 */
final class SiteIconImage
{
    /** Twice the size of the largest cell, with the proportions of the hexagon. */
    private const WIDTH = 130;
    private const HEIGHT = 150;
    private const TYPES = [IMAGETYPE_PNG, IMAGETYPE_JPEG, IMAGETYPE_GIF, IMAGETYPE_WEBP];

    /** The size of the picture, or 0 when these bytes are not an icon we accept. */
    public function size(string $bytes): int
    {
        if ($this->isIco($bytes)) {
            $entry = $this->largestIcoEntry($bytes) ?? ['size' => 0, 'data' => ''];

            // A PNG inside says its own size, whatever the list of the file announces.
            return str_starts_with($entry['data'], "\x89PNG") ? $this->size($entry['data']) : $entry['size'];
        }
        $info = @getimagesizefromstring($bytes);

        return $info !== false && in_array($info[2], self::TYPES, true) && max($info[0], $info[1]) <= 2048
            ? min($info[0], $info[1])
            : 0;
    }

    /** @return string|null PNG, or null when this server cannot draw this picture */
    public function compose(string $bytes): ?string
    {
        if (!function_exists('imagecreatefromstring')) {
            return null;
        }
        $data = $this->isIco($bytes) ? $this->largestIcoEntry($bytes)['data'] ?? '' : $bytes;
        $icon = $data === $bytes || str_starts_with($data, "\x89PNG") ? @imagecreatefromstring($data) : $this->bitmap($data);
        if ($icon === false) {
            return null;
        }
        imagepalettetotruecolor($icon);

        [$width, $height] = [imagesx($icon), imagesy($icon)];
        $inset = [max(1, (int) round($width * .05)), max(1, (int) round($height * .05))];
        $sides = [
            $this->pixel($icon, intdiv($width, 2), $inset[1]),
            $this->pixel($icon, intdiv($width, 2), $height - 1 - $inset[1]),
            $this->pixel($icon, $inset[0], intdiv($height, 2)),
            $this->pixel($icon, $width - 1 - $inset[0], intdiv($height, 2)),
        ];
        $box = [0, 0, $width, $height];
        [$ink, $light, $holes] = $this->inkOf($icon, $width, $height);
        if ($ink === null) {
            return null;
        }

        if (!$holes && max(array_column($sides, 'alpha')) < 24) {
            // A full tile, without its border: its colour goes on around it, or it covers the cell when it has several.
            $box = [$inset[0], $inset[1], max(1, $width - 2 * $inset[0]), max(1, $height - 2 * $inset[1])];
            $ground = $this->average($sides);
            $even = max(array_map(fn (array $side): int => $this->distance($side, $ground), $sides)) < 30;
            $scale = $even ? self::WIDTH * .95 / max($width, $height) : self::HEIGHT / min($box[2], $box[3]);
        } else {
            $box = $ink;
            $ground = $light > .8 ? ['red' => 22, 'green' => 52, 'blue' => 41] : ['red' => 255, 'green' => 255, 'blue' => 255];
            $scale = min(self::WIDTH * .6 / $box[2], self::HEIGHT * .52 / $box[3]);
        }

        $cell = imagecreatetruecolor(self::WIDTH, self::HEIGHT);
        imagefill($cell, 0, 0, (int) imagecolorallocate($cell, $ground['red'], $ground['green'], $ground['blue']));
        $drawn = [max(1, (int) round($box[2] * $scale)), max(1, (int) round($box[3] * $scale))];
        imagecopyresampled(
            $cell, $icon,
            intdiv(self::WIDTH - $drawn[0], 2), intdiv(self::HEIGHT - $drawn[1], 2), $box[0], $box[1],
            $drawn[0], $drawn[1], $box[2], $box[3],
        );
        ob_start();
        imagepng($cell, null, 9);

        return ob_get_clean() ?: null;
    }

    private function isIco(string $bytes): bool
    {
        return str_starts_with($bytes, "\0\0\1\0");
    }

    /** @return array{size: int, bits: int, data: string}|null */
    private function largestIcoEntry(string $bytes): ?array
    {
        $count = strlen($bytes) >= 6 ? unpack('v', $bytes, 4)[1] : 0;
        $best = null;
        for ($i = 0; $i < min($count, 24) && strlen($bytes) >= 22 + 16 * $i; ++$i) {
            $entry = unpack('Cwidth/Cheight/Ccolors/Cnone/vplanes/vbits/Vlength/Voffset', $bytes, 6 + 16 * $i);
            $size = $entry['width'] ?: 256;
            $better = $best === null || [$size, $entry['bits']] > [$best['size'], $best['bits']];
            if ($better && $entry['offset'] + $entry['length'] <= strlen($bytes)) {
                $best = ['size' => $size, 'bits' => $entry['bits'], 'data' => substr($bytes, $entry['offset'], $entry['length'])];
            }
        }

        return $best;
    }

    /** The bitmaps of older .ico files, which GD does not read: 32 bits a pixel, from the bottom up. */
    private function bitmap(string $data): \GdImage|false
    {
        $head = strlen($data) > 40 ? unpack('Vlength/Vwidth/Vheight/vplanes/vbits', $data) : ['bits' => 0];
        $size = $head['width'] ?? 0;
        if ($head['bits'] !== 32 || $size < 1 || $size > 256 || strlen($data) < $head['length'] + $size * $size * 4) {
            return false;
        }
        $image = imagecreatetruecolor($size, $size);
        imagealphablending($image, false);
        foreach (unpack('V*', substr($data, $head['length'], $size * $size * 4)) as $i => $pixel) {
            $solid = ($pixel >> 24) & 0xFF;
            imagesetpixel($image, ($i - 1) % $size, $size - 1 - intdiv($i - 1, $size), ((255 - $solid) >> 1) << 24 | $pixel & 0xFFFFFF);
        }

        return $image;
    }

    /** @return array{red: int, green: int, blue: int, alpha: int} alpha: 0 is solid, 127 is nothing */
    private function pixel(\GdImage $image, int $x, int $y): array
    {
        return imagecolorsforindex($image, (int) imagecolorat($image, $x, $y));
    }

    /** @param list<array{red: int, green: int, blue: int}> $colors */
    private function average(array $colors): array
    {
        $mean = static fn (string $channel): int => (int) round(array_sum(array_column($colors, $channel)) / count($colors));

        return ['red' => $mean('red'), 'green' => $mean('green'), 'blue' => $mean('blue')];
    }

    private function distance(array $a, array $b): int
    {
        return max(abs($a['red'] - $b['red']), abs($a['green'] - $b['green']), abs($a['blue'] - $b['blue']));
    }

    /**
     * Where the logo is, how light it is (0 to 1), and whether one sees through its middle.
     *
     * @return array{0: ?array{int, int, int, int}, 1: float, 2: bool}
     */
    private function inkOf(\GdImage $icon, int $width, int $height): array
    {
        $step = max(1, intdiv(max($width, $height), 96));
        [$left, $top, $right, $bottom, $count, $light, $middle, $empty] = [$width, $height, -1, -1, 0, 0.0, 0, 0];
        for ($y = 0; $y < $height; $y += $step) {
            for ($x = 0; $x < $width; $x += $step) {
                $pixel = $this->pixel($icon, $x, $y);
                $central = abs($x / $width - .5) < .3 && abs($y / $height - .5) < .3;
                $middle += (int) $central;
                if ($pixel['alpha'] > 90) {
                    $empty += (int) $central;
                    continue;
                }
                [$left, $top, $right, $bottom] = [min($left, $x), min($top, $y), max($right, $x), max($bottom, $y)];
                $light += (.299 * $pixel['red'] + .587 * $pixel['green'] + .114 * $pixel['blue']) / 255;
                ++$count;
            }
        }

        return $count === 0 ? [null, 0.0, true] : [
            [$left, $top, min($width - $left, $right - $left + $step), min($height - $top, $bottom - $top + $step)],
            $light / $count,
            $empty > $middle * .02,
        ];
    }
}
