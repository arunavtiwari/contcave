import type { FormEventHandler, ReactNode } from "react";

import Button from "@/components/ui/Button";
import Heading from "@/components/ui/Heading";
import MobileActionBar, { MOBILE_BAR_BUTTON } from "@/components/ui/MobileActionBar";

type Props = {
  title: string;
  subtitle: string;
  submitLabel: string;
  isLoading: boolean;
  onSubmit: FormEventHandler<HTMLFormElement>;
  children: ReactNode;
};

export default function AuthFormScreen({ title, subtitle, submitLabel, isLoading, onSubmit, children }: Props) {
  return (
    <div className="flex flex-col items-center px-6 pt-8 md:min-h-[calc(100vh-80px)] md:justify-center md:bg-muted md:py-12 lg:px-8">
      <div className="w-full max-w-md md:mx-auto">
        <div className="bg-background md:rounded-lg md:border md:border-border md:px-10 md:py-8">
          <div className="mb-6">
            <Heading title={title} subtitle={subtitle} center />
          </div>
          <form className="space-y-6" onSubmit={onSubmit}>
            {children}
            <MobileActionBar>
              <Button type="submit" disabled={isLoading} label={submitLabel} className={MOBILE_BAR_BUTTON} />
            </MobileActionBar>
          </form>
        </div>
      </div>
    </div>
  );
}
