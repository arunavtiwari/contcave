"use client";

import { type ReactNode, useState } from "react";
import { FiChevronLeft } from "react-icons/fi";
import { HiOutlineChevronLeft, HiOutlineChevronRight, HiOutlineVideoCamera } from "react-icons/hi";
import { IoClose } from "react-icons/io5";

import VideoTourModal from "@/components/modals/VideoTourModal";
import Breadcrumbs from "@/components/ui/Breadcrumbs";
import Button from "@/components/ui/Button";
import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious, useCarousel } from "@/components/ui/Carousel";
import Dialog, { DialogTitle } from "@/components/ui/Dialog";
import MediaButton from "@/components/ui/MediaButton";
import StoredImage from "@/components/ui/StoredImage";
import { useInAppBack } from "@/hooks/useInAppBack";
import type { BreadcrumbItem } from "@/lib/seo";
import { cn } from "@/lib/utils";

type Props = {
  title: string;
  locationValue: string;
  kind?: string;
  imageSrc: string[];
  videoSrc?: string | null;
  breadcrumbs: BreadcrumbItem[];
  mobileActions?: ReactNode;
};

const PHOTO_BUTTON = "block overflow-hidden rounded-none border-0 p-0";
const FULL_BLEED = "-mx-6 md:mx-0 md:mt-4";

function SlideCounter() {
  const { selectedIndex, slideCount } = useCarousel();
  if (slideCount < 2) return null;
  return (
    <span className="rounded-full bg-foreground/70 px-2.5 py-1 text-xs font-medium text-background backdrop-blur-md md:hidden">
      {selectedIndex + 1} / {slideCount}
    </span>
  );
}

function ListingHead({ title, locationValue, kind, imageSrc, videoSrc, breadcrumbs, mobileActions }: Props) {
  const goBack = useInAppBack("/studios");
  const altPrefix = `${title} – ${kind || "Studio"}${locationValue ? ` in ${locationValue}` : ""}`;
  const photoAlt = (index: number) => `${altPrefix}, photo ${index + 1}`;
  const [showVideoModal, setShowVideoModal] = useState(false);
  const [selectedImageIndex, setSelectedImageIndex] = useState<number>(0);
  const [loaded, setLoaded] = useState<boolean[]>(new Array(imageSrc.length).fill(false));
  const [prevImageSignature, setPrevImageSignature] = useState(imageSrc.join("|"));
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [activeLightboxIndex, setActiveLightboxIndex] = useState(0);

  const imageSignature = imageSrc.join("|");
  if (imageSignature !== prevImageSignature) {
    setPrevImageSignature(imageSignature);
    setLoaded(new Array(imageSrc.length).fill(false));
  }

  const handleImageLoad = (index: number) => {
    setLoaded(prev => {
      const updated = [...prev];
      updated[index] = true;
      return updated;
    });
  };

  const handleImageClick = (index: number) => {
    setSelectedImageIndex(index);
    setActiveLightboxIndex(index);
    setIsLightboxOpen(true);
  };

  const showCarousel = imageSrc.length < 5;

  const skeletonClasses = (index: number) =>
    !loaded[index] ? "bg-muted animate-pulse" : "";

  const imageOpacityClasses = (index: number) =>
    `${loaded[index] ? "opacity-100" : "opacity-0"} transition-opacity duration-500`;

  const renderImageWithSkeleton = (src: string, index: number) => (
    <Button variant="ghost" aria-label={`Open photo ${index + 1}`} className={cn(PHOTO_BUTTON, "h-full", skeletonClasses(index))} onClick={() => handleImageClick(index)}>
      <StoredImage
        src={src}
        alt={photoAlt(index)}
        fill
        sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
        loading="eager"
        onLoad={() => handleImageLoad(index)}
        className={`object-cover hover:brightness-90 ${imageOpacityClasses(index)}`}
      />
    </Button>
  );

  const galleryActions = (counter?: ReactNode) => (
    <div className="absolute bottom-4 right-4 z-20 flex items-center gap-2">
      {videoSrc && (
        <Button
          label="Video tour"
          icon={HiOutlineVideoCamera}
          onClick={() => setShowVideoModal(true)}
          variant="glass"
          fit
        />
      )}
      <Button
        label="Show all photos"
        onClick={() => handleImageClick(0)}
        variant="glass"
        fit
        className={cn(counter && "hidden md:flex")}
      />
      {counter}
    </div>
  );

  const sliderContent = (
    <Carousel opts={{ loop: imageSrc.length > 1, startIndex: selectedImageIndex }} className="group">
      <div className="absolute inset-x-0 top-0 z-20 flex items-center justify-between p-4 md:hidden">
        <MediaButton icon={FiChevronLeft} tone="light" size="md" aria-label="Back" onClick={goBack} />
        {mobileActions}
      </div>
      <CarouselContent viewportClassName="w-full aspect-4/3 lg:aspect-auto lg:h-[60vh] md:rounded-2xl" className="h-full">
        {imageSrc.map((url, index) => (
          <CarouselItem key={index} className="relative h-full">
            <Button variant="ghost" aria-label={`Open photo ${index + 1}`} className={cn(PHOTO_BUTTON, "h-full", skeletonClasses(index))} onClick={() => handleImageClick(index)}>
              <StoredImage
                src={url}
                alt={photoAlt(index)}
                fill
                sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                loading={index === 0 ? "eager" : "lazy"}
                fetchPriority={index === 0 ? "high" : "auto"}
                onLoad={() => handleImageLoad(index)}
                className={`object-cover w-full ${imageOpacityClasses(index)}`}
              />
            </Button>
          </CarouselItem>
        ))}
      </CarouselContent>

      <CarouselPrevious icon={HiOutlineChevronLeft} tone="dark" size="md" aria-label="Previous photo" className="absolute top-1/2 left-3 -translate-y-1/2 z-10 opacity-0 group-hover:opacity-100 focus-visible:opacity-100" />
      <CarouselNext icon={HiOutlineChevronRight} tone="dark" size="md" aria-label="Next photo" className="absolute top-1/2 right-3 -translate-y-1/2 z-10 opacity-0 group-hover:opacity-100 focus-visible:opacity-100" />
      {galleryActions(<SlideCounter />)}
    </Carousel>
  );

  return (
    <>
      <div className="hidden md:block">
        <Breadcrumbs items={breadcrumbs.slice(0, -1)} />
      </div>

      {showCarousel ? (
        <div className={FULL_BLEED}>
          {sliderContent}
        </div>
      ) : (
        <>
          <div className="relative hidden lg:grid lg:grid-cols-2 gap-1 mt-4 overflow-hidden rounded-2xl">
            <Button variant="ghost" aria-label="Open photo 1" className={cn(PHOTO_BUTTON, "h-113.75", skeletonClasses(0))} onClick={() => handleImageClick(0)}>
              {imageSrc[0] && (
                <StoredImage
                  src={imageSrc[0]}
                  alt={photoAlt(0)}
                  fill
                  sizes="(max-width: 768px) 100vw, 50vw"
                  loading="eager"
                  fetchPriority="high"
                  onLoad={() => handleImageLoad(0)}
                  className={`object-cover hover:brightness-90 ${imageOpacityClasses(0)}`}
                />
              )}
            </Button>

            <div className="grid grid-rows-2 grid-cols-2 gap-1 h-113.75">
              {imageSrc[1] && renderImageWithSkeleton(imageSrc[1], 1)}
              {imageSrc[2] && renderImageWithSkeleton(imageSrc[2], 2)}
              {imageSrc[3] && renderImageWithSkeleton(imageSrc[3], 3)}
              {imageSrc[4] && (
                <div className={`relative w-full h-full overflow-hidden ${skeletonClasses(4)}`}>
                  <StoredImage
                    src={imageSrc[4]}
                    alt={photoAlt(4)}
                    fill
                    loading="eager"
                    sizes="(max-width: 768px) 100vw, 33vw"
                    onLoad={() => handleImageLoad(4)}
                    className={`object-cover hover:brightness-90 ${imageOpacityClasses(4)} cursor-pointer`}
                  />
                  <Button variant="ghost" aria-label="Open photo 5" className="absolute inset-0 h-auto rounded-none border-0 p-0 hover:bg-transparent" onClick={() => handleImageClick(4)} />
                </div>
              )}
            </div>
            {galleryActions()}
          </div>

          <div className={cn(FULL_BLEED, "lg:hidden")}>
            {sliderContent}
          </div>
        </>
      )}

      {videoSrc && (
        <>
          <VideoTourModal
            isOpen={showVideoModal}
            onClose={() => setShowVideoModal(false)}
            videoSrc={videoSrc}
            title={title}
          />
        </>
      )}

      <Dialog
        open={isLightboxOpen}
        onOpenChange={setIsLightboxOpen}
        modalOnly
        overlayClassName="bg-foreground/70 backdrop-blur-md"
        className="inset-0 left-0 top-0 flex translate-x-0 translate-y-0 flex-col items-center justify-center"
      >
          <DialogTitle className="sr-only">Photo gallery</DialogTitle>
          <Carousel
            opts={{ loop: imageSrc.length > 1, startIndex: selectedImageIndex }}
            onSelect={setActiveLightboxIndex}
            className="flex size-full flex-col items-center justify-center"
          >
          <div className="absolute top-0 inset-x-0 h-20 px-6 md:px-10 flex items-center justify-between z-50 bg-linear-to-b from-foreground/80 to-transparent">
            <Button
              onClick={() => setIsLightboxOpen(false)}
              aria-label="Close"
              variant="ghost"
              icon={IoClose}
              fit
              className="text-background rounded-full md:rounded-lg p-2 md:px-4 md:py-2 [&_svg]:shrink-0 hover:bg-background/10"
            >
              <span className="leading-none hidden md:inline">Close</span>
            </Button>
            <div className="text-background/80 text-sm font-medium select-none">
              {activeLightboxIndex + 1} / {imageSrc.length}
            </div>
            <div className="w-20 hidden md:block" />
          </div>

          <div className="w-full h-full max-w-screen-2xl max-h-screen flex items-center justify-center group relative">
            <div className="w-full h-full">
              <CarouselContent viewportClassName="h-full" className="h-full">
                {imageSrc.map((url, index) => (
                  <CarouselItem key={index} className="h-full">
                    <div className="h-screen w-full flex items-center justify-center select-none cursor-grab active:cursor-grabbing">
                      <div className="relative h-[80vh] w-full">
                        <StoredImage
                          src={url}
                          alt={photoAlt(index)}
                          fill
                          sizes="100vw"
                          className={`object-contain ${imageOpacityClasses(index)}`}
                          onLoad={() => handleImageLoad(index)}
                          loading={index === selectedImageIndex ? "eager" : "lazy"}
                          draggable={false}
                        />
                      </div>
                    </div>
                  </CarouselItem>
                ))}
              </CarouselContent>
            </div>

            <CarouselPrevious icon={HiOutlineChevronLeft} tone="clear" size="lg" aria-label="Previous photo" className="absolute left-4 md:left-6 top-1/2 -translate-y-1/2 z-50 hidden md:inline-flex" />
            <CarouselNext icon={HiOutlineChevronRight} tone="clear" size="lg" aria-label="Next photo" className="absolute right-4 md:right-6 top-1/2 -translate-y-1/2 z-50 hidden md:inline-flex" />
          </div>
          </Carousel>
      </Dialog>
    </>
  );
}

export default ListingHead;

