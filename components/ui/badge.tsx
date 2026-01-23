import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const badgeVariants = cva(
  'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2',
  {
    variants: {
      variant: {
        default:
          'border-transparent bg-fairy-600 text-white shadow',
        secondary:
          'border-transparent bg-secondary text-secondary-foreground',
        destructive:
          'border-transparent bg-destructive text-destructive-foreground shadow',
        outline: 'text-foreground',
        fire: 'border-transparent bg-fire-primary/20 text-fire-primary',
        fresh: 'border-transparent bg-fresh-primary/20 text-fresh-primary',
        forgotten: 'border-transparent bg-forgotten-primary/20 text-forgotten-primary',
        found: 'border-transparent bg-found-primary/20 text-found-primary',
        lost: 'border-transparent bg-lost-primary/20 text-lost-primary',
        flip: 'border-transparent bg-flip-primary/20 text-flip-primary',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props} />
  )
}

export { Badge, badgeVariants }
