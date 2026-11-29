"use client";

import Button from "@/components/ui/Button";
import useUIStore from "@/hooks/useUIStore";

export default function ListYourSpaceButton() {
  const onOpen = useUIStore((state) => state.onOpen);
  return <Button label="List your space" onClick={() => onOpen("rent")} rounded fit className="px-8" />;
}
