"use client";

import "swiper/css";
import "swiper/css/navigation";

import Image from "next/image";
import { useState } from "react";
import { HiOutlineChevronLeft, HiOutlineChevronRight, HiOutlineVideoCamera } from "react-icons/hi";
import { IoClose } from "react-icons/io5";
import { Keyboard, Navigation } from "swiper/modules";
import { Swiper, SwiperSlide } from "swiper/react";

import Modal from "@/components/modals/Modal";
import VideoTourModal from "@/components/modals/VideoTourModal";
import Breadcrumbs from "@/components/ui/Breadcrumbs";
import Button from "@/components/ui/Button";
import Dialog, { DialogTitle } from "@/components/ui/Dialog";
import MediaButton from "@/components/ui/MediaButton";
import type { BreadcrumbItem } from "@/lib/seo";
import { cn } from "@/lib/utils";

type Props = {
  title: string;
  locationValue: string;
  kind?: string;
  imageSrc: string[];
  videoSrc?: string | null;
  breadcrumbs: BreadcrumbItem[];
};

const PHOTO_BUTTON = "block overflow-hidden rounded-none border-0 p-0";

function ListingHead({ title, locationValue, kind, imageSrc, videoSrc, breadcrumbs }: Props) {
  const altPrefix = `${title} – ${kind || "Studio"}${locationValue ? ` in ${locationValue}` : ""}`;
  const photoAlt = (index: number) => `${altPrefix}, photo ${index + 1}`;
  const [showModal, setShowModal] = useState(false);
  const [showVideoModal, setShowVideoModal] = useState(false);
  const [selectedImageIndex, setSelectedImageIndex] = useState<number>(0);
  const [loaded, setLoaded] = useState<boolean[]>(new Array(imageSrc.length).fill(false));
  const [prevImageSignature, setPrevImageSignature] = useState(imageSrc.join("|"));
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [activeLightboxIndex, setActiveLightboxIndex] = useState(0);
  const [prevSelectedImageIndex, setPrevSelectedImageIndex] = useState<number>(0);

  if (selectedImageIndex !== prevSelectedImageIndex) {
    setPrevSelectedImageIndex(selectedImageIndex);
    setActiveLightboxIndex(selectedImageIndex);
  }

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

  const handleModalImageClick = (index: number) => {
    setSelectedImageIndex(index);
    setActiveLightboxIndex(index);
    setIsLightboxOpen(true);
  };

  const handleShowAllPhotos = () => {
    setShowModal(true);
  };

  const showCarousel = imageSrc.length < 5;

  const skeletonClasses = (index: number) =>
    !loaded[index] ? "bg-muted animate-pulse" : "";

  const imageOpacityClasses = (index: number) =>
    `${loaded[index] ? "opacity-100" : "opacity-0"} transition-opacity duration-500`;

  const renderImageWithSkeleton = (src: string, index: number) => (
    <Button variant="ghost" aria-label={`Open photo ${index + 1}`} className={cn(PHOTO_BUTTON, "h-full", skeletonClasses(index))} onClick={() => handleImageClick(index)}>
      <Image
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

  const modalContent = (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 py-2">
      {imageSrc.map((url, index) => {
        const isHero = index === 0;
        return (
          <Button
            variant="ghost"
            aria-label={`Open photo ${index + 1}`}
            key={index}
            className={cn(
              isHero ? "col-span-1 md:col-span-2 h-96 sm:h-112 md:h-130" : "col-span-1 h-72 sm:h-84 md:h-96",
              "group overflow-hidden rounded-2xl border-border/40 p-0 bg-neutral-950/5 hover:bg-neutral-950/5 dark:bg-neutral-900/40 dark:hover:bg-neutral-900/40 transition-all hover:border-border",
              skeletonClasses(index)
            )}
            onClick={() => handleModalImageClick(index)}
          >
            <div className="absolute inset-0 overflow-hidden opacity-25 dark:opacity-20 filter blur-xl scale-110 pointer-events-none">
              <Image
                src={url}
                alt=""
                fill
                sizes="25vw"
                className="object-cover"
                aria-hidden="true"
              />
            </div>
            <Image
              src={url}
              alt={photoAlt(index)}
              fill
              sizes={isHero ? "(max-width: 768px) 100vw, 80vw" : "(max-width: 768px) 100vw, 45vw"}
              onLoad={() => handleImageLoad(index)}
              className={`relative z-10 object-contain group-hover:scale-[1.01] transition-transform duration-300 ${imageOpacityClasses(index)}`}
            />
            <span className="glass text-foreground border-border/40 absolute bottom-3 right-3 z-20 text-xs font-medium px-2.5 py-1 rounded-full border select-none">
              {index + 1} / {imageSrc.length}
            </span>
          </Button>
        );
      })}
    </div>
  );

  const galleryActions = (
    <div className="absolute bottom-4 right-4 z-20 flex gap-2">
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
        onClick={handleShowAllPhotos}
        variant="glass"
        fit
      />
    </div>
  );

  const sliderContent = (
    <div className="relative group">
      <Swiper
        modules={[Navigation]}
        loop={imageSrc.length > 1}
        speed={500}
        navigation={{
          nextEl: '.swiper-button-next-custom',
          prevEl: '.swiper-button-prev-custom',
        }}
        initialSlide={selectedImageIndex || 0}
        className="w-full aspect-4/3 lg:aspect-auto lg:h-[60vh] rounded-2xl"
      >
        {imageSrc.map((url, index) => (
          <SwiperSlide key={index}>
            <Button variant="ghost" aria-label={`Open photo ${index + 1}`} className={cn(PHOTO_BUTTON, "h-full", skeletonClasses(index))} onClick={() => handleImageClick(index)}>
              <Image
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
          </SwiperSlide>
        ))}
      </Swiper>

      <MediaButton icon={HiOutlineChevronLeft} tone="dark" size="md" aria-label="Previous photo" className="swiper-button-prev-custom absolute top-1/2 left-3 -translate-y-1/2 z-10 opacity-0 group-hover:opacity-100 focus-visible:opacity-100" />
      <MediaButton icon={HiOutlineChevronRight} tone="dark" size="md" aria-label="Next photo" className="swiper-button-next-custom absolute top-1/2 right-3 -translate-y-1/2 z-10 opacity-0 group-hover:opacity-100 focus-visible:opacity-100" />
      {galleryActions}
    </div>
  );

  return (
    <>
      <Breadcrumbs items={breadcrumbs.slice(0, -1)} />

      {showCarousel ? (
        <div className="mt-4">
          {sliderContent}
        </div>
      ) : (
        <>
          <div className="relative hidden lg:grid lg:grid-cols-2 gap-1 mt-4 overflow-hidden rounded-2xl">
            <Button variant="ghost" aria-label="Open photo 1" className={cn(PHOTO_BUTTON, "h-113.75", skeletonClasses(0))} onClick={() => handleImageClick(0)}>
              {imageSrc[0] && (
                <Image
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
                  <Image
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
            {galleryActions}
          </div>

          <div className="lg:hidden mt-4">
            {sliderContent}
          </div>
        </>
      )}

      <Modal
        isOpen={showModal}
        onCloseAction={() => setShowModal(false)}
        title={`All Photos (${imageSrc.length})`}
        body={modalContent}
        customWidth="md:w-5/6 lg:w-4/5 xl:w-3/4 max-w-6xl"
      />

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
          <div className="absolute top-0 inset-x-0 h-20 px-6 md:px-10 flex items-center justify-between z-50 bg-linear-to-b from-foreground/80 to-transparent">
            <Button
              onClick={() => setIsLightboxOpen(false)}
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
              <Swiper
                modules={[Navigation, Keyboard]}
                keyboard={{ enabled: true }}
                loop={imageSrc.length > 1}
                initialSlide={selectedImageIndex}
                className="h-full"
                navigation={{
                  nextEl: '.swiper-lb-next',
                  prevEl: '.swiper-lb-prev',
                }}
                onSlideChange={(swiper) => setActiveLightboxIndex(swiper.realIndex)}
              >
                {imageSrc.map((url, index) => (
                  <SwiperSlide key={index}>
                    <div className="h-screen w-full flex items-center justify-center select-none cursor-grab active:cursor-grabbing">
                      <div className="relative h-[80vh] w-full">
                        <Image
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
                  </SwiperSlide>
                ))}
              </Swiper>
            </div>

            <MediaButton icon={HiOutlineChevronLeft} tone="clear" size="lg" aria-label="Previous photo" className="swiper-lb-prev absolute left-4 md:left-6 top-1/2 -translate-y-1/2 z-50 hidden md:inline-flex" />
            <MediaButton icon={HiOutlineChevronRight} tone="clear" size="lg" aria-label="Next photo" className="swiper-lb-next absolute right-4 md:right-6 top-1/2 -translate-y-1/2 z-50 hidden md:inline-flex" />
          </div>
      </Dialog>
    </>
  );
}

export default ListingHead;

