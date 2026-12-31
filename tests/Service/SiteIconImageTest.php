<?php

namespace App\Tests\Service;

use App\Service\SiteIconImage;
use PHPUnit\Framework\TestCase;

/** @requires extension gd */
final class SiteIconImageTest extends TestCase
{
    public function testOnlyPicturesOfAReasonableSizeAreAccepted(): void
    {
        $images = new SiteIconImage();

        self::assertSame(64, $images->size($this->png(64, [0, 90, 200])));
        self::assertSame(0, $images->size('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"/>'));
        self::assertSame(0, $images->size('<!doctype html><title>Page introuvable</title>'));
        self::assertSame(0, $images->size($this->pngHeader(30000)));
        self::assertSame(48, $images->size($this->ico($this->png(48, [0, 90, 200]), 48)));
        self::assertSame(0, $images->size($this->ico($this->pngHeader(30000), 48)), 'A small .ico must not hide a giant picture.');
    }

    public function testTheColourOfAFullTileRunsToTheEdges(): void
    {
        $cell = $this->composed($this->png(96, [0, 90, 200]));

        self::assertSame([130, 150], [imagesx($cell), imagesy($cell)]);
        self::assertSame([0, 90, 200], $this->colorAt($cell, 0, 0));
        self::assertSame([0, 90, 200], $this->colorAt($cell, 65, 75));
    }

    public function testALogoWithoutBackgroundGetsOneThatShowsIt(): void
    {
        $dark = $this->composed($this->logo([20, 20, 20]));
        self::assertSame([255, 255, 255], $this->colorAt($dark, 2, 2));
        self::assertLessThan(60, $this->colorAt($dark, 65, 60)[0]);

        $pale = $this->composed($this->logo([250, 250, 250]));
        self::assertLessThan(60, $this->colorAt($pale, 2, 2)[0]);
        self::assertGreaterThan(200, $this->colorAt($pale, 65, 60)[0]);
    }

    public function testTheBitmapsOfOldIconFilesAreRead(): void
    {
        // 16 pixels a side, blue, green, red then opacity
        $bitmap = pack('VVVvvVVVVVV', 40, 16, 32, 1, 32, 0, 0, 0, 0, 0, 0).str_repeat("\x20\x40\xC0\xFF", 256);

        self::assertSame([192, 64, 32], $this->colorAt($this->composed($this->ico($bitmap, 16)), 65, 75));
        self::assertNull((new SiteIconImage())->compose($this->ico('not a picture', 16)));
    }

    private function composed(string $bytes): \GdImage
    {
        $png = (new SiteIconImage())->compose($bytes);
        self::assertNotNull($png);

        return imagecreatefromstring($png);
    }

    /** @return array{int, int, int} */
    private function colorAt(\GdImage $image, int $x, int $y): array
    {
        $color = imagecolorsforindex($image, imagecolorat($image, $x, $y));

        return [$color['red'], $color['green'], $color['blue']];
    }

    private function png(int $size, array $color): string
    {
        $image = imagecreatetruecolor($size, $size);
        imagefill($image, 0, 0, imagecolorallocate($image, ...$color));

        return $this->bytes($image);
    }

    /** A ring: one sees through its middle. */
    private function logo(array $color): string
    {
        $image = imagecreatetruecolor(96, 96);
        imagesavealpha($image, true);
        imagefill($image, 0, 0, imagecolorallocatealpha($image, 0, 0, 0, 127));
        imagesetthickness($image, 12);
        $ink = imagecolorallocate($image, ...$color);
        foreach ([[20, 20, 76, 20], [20, 76, 76, 76], [20, 20, 20, 76], [76, 20, 76, 76], [20, 40, 76, 40]] as $line) {
            imageline($image, ...[...$line, $ink]);
        }

        return $this->bytes($image);
    }

    private function bytes(\GdImage $image): string
    {
        ob_start();
        imagepng($image);

        return (string) ob_get_clean();
    }

    private function pngHeader(int $size): string
    {
        $header = 'IHDR'.pack('NNCCCCC', $size, $size, 8, 6, 0, 0, 0);

        return "\x89PNG\r\n\x1a\n".pack('N', 13).$header.pack('N', crc32($header));
    }

    private function ico(string $data, int $size): string
    {
        return "\0\0\1\0".pack('vCCCCvvVV', 1, $size, $size, 0, 0, 1, 32, strlen($data), 22).$data;
    }
}
