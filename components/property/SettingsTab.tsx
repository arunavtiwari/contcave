"use client";

import React from "react";

import Button from "@/components/ui/Button";
import Heading from "@/components/ui/Heading";

interface SettingsTabProps {
  setIsDeleteModalOpen: (open: boolean) => void;
}

const SettingsTab: React.FC<SettingsTabProps> = ({ setIsDeleteModalOpen }) => {
  return (
    <div className="flex flex-col gap-5 sm:gap-8 min-h-150">
      <Heading title="Property settings" subtitle="Manage your property settings and danger zone actions" />

      <div className="flex flex-col gap-4 p-6 max-md:p-5 border-2 border-destructive/20 rounded-xl max-md:rounded-2xl bg-destructive/10">
        <h3 className="text-lg font-semibold text-danger-text">Danger zone</h3>
        <p className="text-sm max-md:text-base text-muted-foreground">
          <span className="font-semibold">Warning:</span> Deleting your property will permanently remove all your
          data and cannot be undone. This action is irreversible.
        </p>
        <div className="w-fit max-md:w-full">
          <Button
            label="Delete property"
            onClick={() => setIsDeleteModalOpen(true)}
            outline
            rounded
            className="px-6 border-2 border-destructive text-danger-text hover:bg-destructive hover:text-background max-md:h-12"
          />
        </div>
      </div>
    </div>
  );
};

export default SettingsTab;
