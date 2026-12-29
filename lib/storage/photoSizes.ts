export const PHOTO_WIDTHS = [320, 640, 1080, 1920] as const;

export type PhotoWidth = (typeof PHOTO_WIDTHS)[number];

export const UNREADABLE_PHOTO_STATUS = 422;

const RESIZABLE_PHOTO = /\.(?:jpe?g|png|webp|avif)$/i;

export const isResizablePhoto = (keyOrUrl: string) => RESIZABLE_PHOTO.test(keyOrUrl);

export const photoSizeOf = (keyOrUrl: string, width: PhotoWidth) => `${keyOrUrl}.w${width}.webp`;

export const allPhotoSizesOf = (keyOrUrl: string) => PHOTO_WIDTHS.map((width) => photoSizeOf(keyOrUrl, width));

export const photoWidthFor = (width: number): PhotoWidth =>
    PHOTO_WIDTHS.find((candidate) => candidate >= width) ?? PHOTO_WIDTHS[PHOTO_WIDTHS.length - 1];
