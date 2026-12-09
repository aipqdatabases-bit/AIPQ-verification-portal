"use client";

import { createContext, useContext, useEffect, useRef, useState, type ComponentProps, type Dispatch, type ReactNode, type SetStateAction } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { IconMenu2, IconX } from "@tabler/icons-react";
import { cn } from "@/lib/utils";

type SidebarContextProps = {
  open: boolean;
  setOpen: Dispatch<SetStateAction<boolean>>;
  animate: boolean;
};

const SidebarContext = createContext<SidebarContextProps | undefined>(undefined);

export function useSidebar() {
  const context = useContext(SidebarContext);
  if (!context) throw new Error("useSidebar must be used within a SidebarProvider");
  return context;
}

type SidebarProps = { children: ReactNode; open?: boolean; setOpen?: Dispatch<SetStateAction<boolean>>; animate?: boolean };

export function SidebarProvider({ children, open, setOpen, animate = true }: SidebarProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  return <SidebarContext.Provider value={{ open: open ?? internalOpen, setOpen: setOpen ?? setInternalOpen, animate }}>
    {children}
  </SidebarContext.Provider>;
}

export function Sidebar(props: SidebarProps) {
  return <SidebarProvider {...props} />;
}

type BodyProps = Omit<ComponentProps<typeof motion.div>, "children"> & { children?: ReactNode };
type MobileProps = Pick<BodyProps, "children" | "className"> & { barClassName?: string };

export function SidebarBody({ mobileClassName, mobileBarClassName, ...props }: BodyProps & {
  mobileClassName?: string;
  mobileBarClassName?: string;
}) {
  return <>
    <DesktopSidebar {...props} />
    <MobileSidebar className={mobileClassName} barClassName={mobileBarClassName}>{props.children}</MobileSidebar>
  </>;
}

export function DesktopSidebar({ className, children, ...props }: BodyProps) {
  const { open, setOpen, animate } = useSidebar();
  const reduced = useReducedMotion();
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const expanded = open || focused || hovered;
  return (
    <motion.div
      {...props}
      className={cn("h-full px-4 py-4 hidden md:flex md:flex-col bg-neutral-100 dark:bg-neutral-800 w-[300px] shrink-0", className)}
      initial={false}
      animate={{ width: !animate || expanded ? "300px" : "60px" }}
      transition={reduced ? { duration: 0 } : undefined}
      onHoverStart={() => setHovered(true)}
      onHoverEnd={() => setHovered(false)}
      onFocus={(event) => setFocused(event.target.matches(":focus-visible"))}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}
      onKeyDown={(event) => { if (event.key === "Escape") { setHovered(false); setFocused(false); setOpen(false); } }}
    >
      <SidebarContext.Provider value={{ open: expanded, setOpen, animate }}>{children}</SidebarContext.Provider>
    </motion.div>
  );
}

export function MobileSidebar({ className, barClassName, children }: MobileProps) {
  const { open, setOpen } = useSidebar();
  const reduced = useReducedMotion();
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    if (open && element && !element.open) element.showModal();
  }, [open]);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 48rem)");
    const close = (event: MediaQueryListEvent) => { if (event.matches) setOpen(false); };
    desktop.addEventListener("change", close);
    return () => desktop.removeEventListener("change", close);
  }, [setOpen]);

  return (
    <div className={cn("h-10 px-4 py-4 flex flex-row md:hidden items-center justify-between bg-neutral-100 dark:bg-neutral-800 w-full", barClassName)}>
      <div className="flex justify-end z-20 w-full">
        <button type="button" aria-label="Open navigation" aria-expanded={open} onClick={() => setOpen(true)}
          className="inline-flex size-8 items-center justify-center border-0 bg-transparent p-0 text-neutral-800 dark:text-neutral-200"><IconMenu2 /></button>
      </div>
      <AnimatePresence>
        {open && (
          <motion.dialog ref={dialog} aria-label="Administration navigation"
            onCancel={(event) => { event.preventDefault(); setOpen(false); }}
            initial={reduced ? false : { x: "-100%", opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={reduced ? undefined : { x: "-100%", opacity: 0 }}
            transition={{ duration: reduced ? 0 : 0.3, ease: "easeInOut" }}
            className={cn("fixed h-full w-full inset-0 bg-white dark:bg-neutral-900 p-10 z-[100] flex flex-col justify-between",
              "m-0 border-0 max-w-none max-h-none", className)}>
            <button type="button" aria-label="Close navigation" className="absolute right-10 top-10 z-50 inline-flex size-8 items-center justify-center border-0 bg-transparent p-0 text-neutral-800 dark:text-neutral-200"
              onClick={() => setOpen(false)}><IconX /></button>
            <SidebarContext.Provider value={{ open: true, setOpen, animate: false }}>
              {children}
            </SidebarContext.Provider>
          </motion.dialog>
        )}
      </AnimatePresence>
    </div>
  );
}

export function SidebarLink({ link, className, badge, ...props }: Omit<ComponentProps<typeof Link>, "href"> & {
  link: { label: string; href: string; icon: ReactNode }; badge?: ReactNode;
}) {
  const { open, animate } = useSidebar();
  const reduced = useReducedMotion();
  const showLabel = !animate || open;
  return (
    <Link {...props} href={link.href} aria-label={link.label} title={showLabel ? undefined : link.label}
      className={cn("flex items-center justify-start gap-5 group/sidebar px-[9px] py-2", className)}>
      {link.icon}
      <motion.span initial={false}
        animate={{ display: showLabel ? "inline-block" : "none", opacity: showLabel ? 1 : 0 }}
        transition={reduced ? { duration: 0 } : undefined}
        className="text-neutral-700 dark:text-neutral-200 text-sm group-hover/sidebar:translate-x-1 transition duration-150 whitespace-pre inline-block !p-0 !m-0 motion-reduce:transition-none motion-reduce:group-hover/sidebar:translate-x-0">
        {link.label}
      </motion.span>
      {showLabel && badge}
    </Link>
  );
}
