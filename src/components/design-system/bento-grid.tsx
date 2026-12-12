import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

// Magic UI BentoGrid (MIT), with intrinsic rows for variable catalogue content.
export function BentoGrid({ children, className, ...props }: ComponentProps<"div">) {
  return <div className={cn("grid w-full auto-rows-auto grid-cols-1 gap-4", className)} {...props}>
    {children}
  </div>;
}
