"use client";

import { motion } from "framer-motion";
import Image from "next/image";
import { useEffect, useState } from "react";

export default function PaymentSuccessAnimation() {
  const [flipped, setFlipped] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setFlipped(true), 1000);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="relative h-14 w-14">
      <motion.div
        className="relative h-full w-full"
        animate={{ rotateY: flipped ? 180 : 0 }}
        transition={{ duration: 0.8, ease: "easeInOut" }}
        style={{ transformStyle: "preserve-3d" }}
      >
        <div className="absolute inset-0 flex items-center justify-center rounded-full bg-success backface-hidden">
          <Image src="/images/icons/tick.png" alt="Booking success" width={56} height={56} priority className="object-cover" />
        </div>
        <div className="absolute inset-0 flex items-center justify-center rounded-full backface-hidden transform-[rotateY(180deg)]">
          <Image
            src="/images/logo/logo_small.png"
            alt="ContCave icon logo"
            width={56}
            height={56}
            priority
            className="object-cover rounded-full"
          />
        </div>
      </motion.div>
    </div>
  );
}
