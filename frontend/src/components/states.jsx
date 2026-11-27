import { CircleAlert, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";

// Loading, problem and empty panels shared by every page, drawn as dashed placeholders.
export function Loading({ children, className }) {
  return (
    <Empty role="status" className={cn("min-h-52 border border-dashed", className)}>
      <EmptyHeader>
        <EmptyMedia variant="icon"><Spinner /></EmptyMedia>
        <EmptyDescription>{children}</EmptyDescription>
      </EmptyHeader>
      <div className="flex w-full max-w-xs flex-col items-center gap-2" aria-hidden="true">
        <Skeleton className="h-2.5 w-full" />
        <Skeleton className="h-2.5 w-4/5" />
        <Skeleton className="h-2.5 w-3/5" />
      </div>
    </Empty>
  );
}

export function Problem({ title, children, actions, className, headingLevel = 3 }) {
  const Heading = `h${headingLevel}`;
  return (
    <Empty role="alert" className={cn("min-h-52 border border-dashed", className)}>
      <EmptyHeader>
        <EmptyMedia variant="icon" className="text-destructive"><CircleAlert /></EmptyMedia>
        {title && <Heading className="text-base font-semibold tracking-tight">{title}</Heading>}
        {children && <EmptyDescription>{children}</EmptyDescription>}
      </EmptyHeader>
      {actions && <EmptyContent className="flex-row flex-wrap justify-center">{actions}</EmptyContent>}
    </Empty>
  );
}

export function Nothing({ title, children, actions, className, icon: Icon = Search, headingLevel = 3 }) {
  const Heading = `h${headingLevel}`;
  return (
    <Empty className={cn("min-h-52 border border-dashed", className)}>
      <EmptyHeader>
        <EmptyMedia variant="icon"><Icon /></EmptyMedia>
        {title && <Heading className="text-base font-semibold tracking-tight">{title}</Heading>}
        {children && <EmptyDescription>{children}</EmptyDescription>}
      </EmptyHeader>
      {actions && <EmptyContent className="flex-row flex-wrap justify-center">{actions}</EmptyContent>}
    </Empty>
  );
}
