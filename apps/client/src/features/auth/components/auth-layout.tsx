import React from "react";
import { Group } from "@mantine/core";
import classes from "./auth.module.css";

type AuthLayoutProps = {
  children: React.ReactNode;
};

export function AuthLayout({ children }: AuthLayoutProps) {
  return (
    <>
      <Group justify="center" gap={8} className={classes.logo}>
        <img
          src="/icons/tag-logo.png"
          alt="TAG Knowledge Base"
          height={40}
          style={{ userSelect: "none" }}
        />
      </Group>
      <main>{children}</main>
    </>
  );
}
