import { forwardRef } from 'react';
import type {
  HTMLAttributes,
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  SelectHTMLAttributes,
  TextareaHTMLAttributes
} from 'react';

// UI_GLOBAL_V7_COMPONENTS
// UI_GLOBAL_V8_COMPONENTS

function classes(...values: Array<string | undefined>) {
  return values.filter(Boolean).join(' ');
}

export const PageTitle = forwardRef<
  HTMLHeadingElement,
  HTMLAttributes<HTMLHeadingElement>
>(function PageTitle({className,...props},ref) {
  return <h1 {...props} ref={ref}
    className={classes('ui-page-title',className)}/>;
});

export const SectionTitle = forwardRef<
  HTMLHeadingElement,
  HTMLAttributes<HTMLHeadingElement>
>(function SectionTitle({className,...props},ref) {
  return <h2 {...props} ref={ref}
    className={classes('ui-section-title',className)}/>;
});

export const Card = forwardRef<
  HTMLElement,
  HTMLAttributes<HTMLElement>
>(function Card({className,...props},ref) {
  return <section {...props} ref={ref}
    className={classes('ui-card min-w-0',className)}/>;
});

export const Panel = forwardRef<
  HTMLDivElement,
  HTMLAttributes<HTMLDivElement>
>(function Panel({className,...props},ref) {
  return <div {...props} ref={ref}
    className={classes('ui-panel',className)}/>;
});

export const Button = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement>
>(function Button({className,...props},ref) {
  return <button {...props} ref={ref}
    className={classes('ui-button',className)}/>;
});

type TabProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  active?: boolean;
};

export const Tab = forwardRef<HTMLButtonElement,TabProps>(
  function Tab({active,className,...props},ref) {
    return <button
      {...props}
      ref={ref}
      aria-pressed={active ?? props['aria-pressed']}
      className={classes('ui-tab',className)}
    />;
  }
);

export const Input = forwardRef<
  HTMLInputElement,
  InputHTMLAttributes<HTMLInputElement>
>(function Input({className,...props},ref) {
  const plain = [
    'checkbox','radio','range','file',
    'hidden','color','image'
  ].includes(props.type || '');

  return <input {...props} ref={ref}
    className={classes(
      plain ? undefined : 'ui-field',
      className
    ) || undefined}/>;
});

export const Select = forwardRef<
  HTMLSelectElement,
  SelectHTMLAttributes<HTMLSelectElement>
>(function Select({className,...props},ref) {
  return <select {...props} ref={ref}
    className={classes('ui-field',className)}/>;
});

export const Textarea = forwardRef<
  HTMLTextAreaElement,
  TextareaHTMLAttributes<HTMLTextAreaElement>
>(function Textarea({className,...props},ref) {
  return <textarea {...props} ref={ref}
    className={classes('ui-field',className)}/>;
});

export const Badge = forwardRef<
  HTMLSpanElement,
  HTMLAttributes<HTMLSpanElement>
>(function Badge({className,...props},ref) {
  return <span {...props} ref={ref}
    className={classes('ui-badge',className)}/>;
});

export function StandardMain({
  className,...props
}: HTMLAttributes<HTMLElement>) {
  return <main {...props}
    className={classes('dl-standard-main',className)}/>;
}

export function LexMain(props: HTMLAttributes<HTMLElement>) {
  return <main {...props}/>;
}

// UI_GLOBAL_V9_COMPONENTS

export const CardBox = forwardRef<
  HTMLDivElement,
  HTMLAttributes<HTMLDivElement>
>(function CardBox({className,...props},ref) {
  return <div {...props} ref={ref}
    className={classes('ui-card-box',className)}/>;
});

export const MetricBox = forwardRef<
  HTMLDivElement,
  HTMLAttributes<HTMLDivElement>
>(function MetricBox({className,...props},ref) {
  return <div {...props} ref={ref}
    className={classes('ui-metric-box',className)}/>;
});

export const CycleBox = forwardRef<
  HTMLDivElement,
  HTMLAttributes<HTMLDivElement>
>(function CycleBox({className,...props},ref) {
  return <div {...props} ref={ref}
    className={classes('ui-cycle-box',className)}/>;
});

export const SectionBox = forwardRef<
  HTMLElement,
  HTMLAttributes<HTMLElement>
>(function SectionBox({className,...props},ref) {
  return <section {...props} ref={ref}
    className={classes('ui-section-box',className)}/>;
});

export const Indicator = forwardRef<
  HTMLSpanElement,
  HTMLAttributes<HTMLSpanElement>
>(function Indicator({className,...props},ref) {
  return <span {...props} ref={ref}
    className={classes('ui-indicator',className)}/>;
});


// UI_GLOBAL_V11_COMPONENTS

export const StatusBox = forwardRef<
  HTMLDivElement,
  HTMLAttributes<HTMLDivElement>
>(function StatusBox(props,ref) {
  return <div {...props} ref={ref}/>;
});

export const StatusIndicator = forwardRef<
  HTMLSpanElement,
  HTMLAttributes<HTMLSpanElement>
>(function StatusIndicator(props,ref) {
  return <span {...props} ref={ref}/>;
});

export const MetricValue = forwardRef<
  HTMLDivElement,
  HTMLAttributes<HTMLDivElement>
>(function MetricValue(props,ref) {
  return <div {...props} ref={ref}/>;
});

export const ContentPanel = forwardRef<
  HTMLElement,
  HTMLAttributes<HTMLElement>
>(function ContentPanel(props,ref) {
  return <section {...props} ref={ref}/>;
});
