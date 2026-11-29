import "swiper/css";
import "swiper/css/free-mode";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { FiImage } from "react-icons/fi";
import { FreeMode } from "swiper/modules";
import { Swiper, SwiperSlide } from "swiper/react";

import Heading from "@/components/ui/Heading";
import QuantityStepper from "@/components/ui/QuantityStepper";
import Tooltip from "@/components/ui/Tooltip";
import { Addon } from "@/types/addon";
type AddonListItem = { name: string; imageUrl?: string };

type AddonItemProps = {
  addon: Addon;
  imgUrl?: string;
  qty: number;
  onQtyChange: (nextQty: number) => void;
};

const toPrice = (v: number | string | undefined) => {
  if (typeof v === "number") return v;
  if (typeof v === "string") {
    const n = parseFloat(v.replace(/[^\d.+-]/g, ""));
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
};

const addonKey = (addon: Addon) => addon.id || addon.name;
const sig = (arr: Addon[]) => arr.map(a => `${addonKey(a)}|${toPrice(a.price)}|${a.qty ?? 0}`).sort().join(",");

const AddonItem: React.FC<AddonItemProps> = ({ addon, imgUrl, qty, onQtyChange }) => {
  const configuredQty = Number(addon.qty);
  const maxQty = addon.qty == null || !Number.isFinite(configuredQty)
    ? Infinity
    : Math.max(0, Math.floor(configuredQty));

  const resolvedImg = imgUrl || addon.imageUrl || "";

  return (
    <div className="flex gap-4 items-center bg-muted/30 rounded-lg p-2 border border-border/10">
      {resolvedImg.trim() ? (
        <div className="relative h-16 w-16 shrink-0 rounded-lg overflow-hidden bg-muted">
          <Image
            src={resolvedImg}
            alt={addon.name}
            fill
            sizes="64px"
            className="object-cover"
          />
        </div>
      ) : (
        <div
          className="h-16 w-16 shrink-0 rounded-lg bg-muted border border-border/40 flex flex-col items-center justify-center gap-0.5 text-muted-foreground"
          aria-label={`${addon.name} image not available`}
        >
          <FiImage size={18} aria-hidden="true" />
          <span className="text-[9px] font-medium leading-none">No image</span>
        </div>
      )}

      <div className="text-sm overflow-hidden flex flex-col gap-2 w-full">
        <div className="flex flex-col gap-0.5 w-full">
          <Tooltip content={addon.name}>
            <p className="truncate text-base font-semibold text-foreground">{addon.name}</p>
          </Tooltip>
          <div className="flex items-center gap-1.5 flex-wrap">
            <p className="text-muted-foreground text-sm">
              {toPrice(addon.price) === 0 ? "Free" : `₹${toPrice(addon.price)}`}
            </p>
            {Number.isFinite(maxQty) && (
              <>
                <span className="h-1 w-1 bg-border rounded-full shrink-0"></span>
                <p className="text-muted-foreground text-sm">
                  {maxQty === 1 ? "Only 1 available" : `${maxQty} available`}
                </p>
              </>
            )}
          </div>
        </div>

        <QuantityStepper value={qty} max={maxQty} onChange={onQtyChange} itemName={addon.name} fill />
      </div>
    </div>
  );
};

type AddonsListProps = {
  addons: Addon[];
  onChange: (selected: Addon[]) => void;
  addonList?: AddonListItem[];
};

const AddonsList: React.FC<AddonsListProps> = ({ addons = [], onChange, addonList = [] }) => {
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const lastSigRef = useRef<string>("");

  useEffect(() => {
    const next: Record<string, number> = {};
    addons.forEach(a => { if (a?.name) next[addonKey(a)] = 0; });
    setQuantities(next);
    lastSigRef.current = "";
  }, [addons]);

  useEffect(() => {
    const withQty = addons.map(a => ({ ...a, qty: quantities[addonKey(a)] ?? 0, price: toPrice(a.price) }));
    const selected = withQty.filter(a => (a.qty ?? 0) > 0 && toPrice(a.price) >= 0);
    const nextSig = sig(selected);
    if (nextSig !== lastSigRef.current) {
      lastSigRef.current = nextSig;
      onChange(selected);
    }
  }, [addons, quantities, onChange]);

  const findImg = useCallback(
    (name?: string) => addonList.find(i => i.name === name)?.imageUrl,
    [addonList]
  );

  const handleQtyChange = useCallback((addon: Addon, nextQty: number) => {
    setQuantities(prev => ({ ...prev, [addonKey(addon)]: Math.max(0, nextQty) }));
  }, []);

  const renderAddonItem = useCallback((addon: Addon) => {
    const qty = quantities[addonKey(addon)] ?? 0;
    const imgUrl = findImg(addon.name);
    return (
      <AddonItem
        addon={addon}
        imgUrl={imgUrl}
        qty={qty}
        onQtyChange={(q) => handleQtyChange(addon, q)}
      />
    );
  }, [quantities, findImg, handleQtyChange]);

  return (
    <div>
      <Heading
        as="h2"
        title="Add-ons"
        variant="h5"
        className="mb-4"
      />

      {/* Mobile: Swiper carousel —  swipe only, no arrows, free-mode momentum */}
      <div className="sm:hidden">
        <Swiper
          modules={[FreeMode]}
          slidesPerView="auto"
          spaceBetween={12}
          freeMode={{
            enabled: true,
            momentum: true,
            momentumRatio: 0.8,
            momentumBounceRatio: 0.6,
          }}
          cssMode={true}
          className="overflow-visible!"
        >
          {addons.length > 0 &&
            addons.map(addon => (
              <SwiperSlide key={addon.id || addon.name} style={{ width: "85%" }}>
                <div className="py-1">
                  {renderAddonItem(addon)}
                </div>
              </SwiperSlide>
            ))}
        </Swiper>
      </div>

      {/* Desktop: Original grid layout */}
      <div className="hidden sm:grid sm:grid-cols-2 gap-4">
        {addons.length > 0 &&
          addons.map(addon => (
            <div key={addon.id || addon.name}>
              {renderAddonItem(addon)}
            </div>
          ))}
      </div>
    </div>
  );
};

export default AddonsList;
