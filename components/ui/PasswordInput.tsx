"use client";

import * as React from "react";
import { FaEye, FaEyeSlash } from "react-icons/fa";

import Button from "@/components/ui/Button";
import Input, { type InputProps } from "@/components/ui/Input";

type PasswordInputProps = Omit<InputProps, "type" | "customRightContent">;

const PasswordInput = React.forwardRef<HTMLInputElement, PasswordInputProps>(({ disabled, ...props }, ref) => {
    const [isVisible, setIsVisible] = React.useState(false);

    return (
        <Input
            ref={ref}
            type={isVisible ? "text" : "password"}
            disabled={disabled}
            customRightContent={
                <Button
                    variant="ghost"
                    isIconOnly
                    size="md"
                    icon={isVisible ? FaEyeSlash : FaEye}
                    aria-label={isVisible ? "Hide password" : "Show password"}
                    aria-pressed={isVisible}
                    aria-controls={props.id}
                    disabled={disabled}
                    onClick={() => setIsVisible((visible) => !visible)}
                    className="-mr-2 size-9 rounded-lg text-muted-foreground hover:bg-transparent hover:text-foreground pointer-coarse:size-11"
                />
            }
            {...props}
        />
    );
});
PasswordInput.displayName = "PasswordInput";

export default PasswordInput;
