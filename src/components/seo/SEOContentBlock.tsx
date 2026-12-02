import { Helmet } from "react-helmet-async";
import { Link } from "react-router-dom";
import * as Tabs from "@radix-ui/react-tabs";
import type { SeoBlock } from "@/content/seoContent";

interface Props {
  block: SeoBlock;
  h1?: string;
  emitFaqSchema?: boolean;
}

const SEOContentBlock = ({ block, h1, emitFaqSchema = true }: Props) => {
  const hasFeatures = Boolean(block.bullets?.length);
  const hasFaq = block.faq.length > 0;

  const faqLd = emitFaqSchema && hasFaq ? {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: block.faq.map(f => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a }
    }))
  } : null;

  const tabClass =
    "shrink-0 border-b-2 border-transparent px-3 sm:px-6 py-4 " +
    "text-xs sm:text-sm font-medium tracking-wide text-muted-foreground " +
    "transition-colors hover:text-foreground " +
    "data-[state=active]:border-red-600 data-[state=active]:text-foreground " +
    "data-[state=active]:font-semibold " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  return (
    <section className="border-t border-border bg-background py-6 sm:py-10">
      <div className="mx-auto w-full max-w-7xl px-5 sm:px-8 lg:px-10">
        <Tabs.Root defaultValue="description" key={block.intro}>
          <Tabs.List
            aria-label="Informações da categoria"
            className="flex justify-start sm:justify-center gap-2 sm:gap-6 overflow-x-auto border-b border-border"
          >
            <Tabs.Trigger value="description" className={tabClass}>
              DESCRIÇÃO
            </Tabs.Trigger>

            {hasFeatures && (
              <Tabs.Trigger value="features" className={tabClass}>
                CARACTERÍSTICAS
              </Tabs.Trigger>
            )}

            {hasFaq && (
              <Tabs.Trigger value="faq" className={tabClass}>
                PERGUNTAS FREQUENTES
              </Tabs.Trigger>
            )}
          </Tabs.List>

          <div className="pt-7 sm:pt-10 pb-3 sm:pb-5">
            {h1 && (
              <h1 className="mb-6 text-xl sm:text-2xl font-semibold text-foreground">
                {h1}
              </h1>
            )}

            <Tabs.Content
              value="description"
              className="space-y-6 focus-visible:outline-none"
            >
              <p className="text-sm sm:text-base leading-7 text-muted-foreground">
                {block.intro}
              </p>

              {block.sections.map((section, index) => (
                <div key={index} className="space-y-2">
                  <h2 className="text-base sm:text-lg font-semibold text-foreground">
                    {section.h2}
                  </h2>
                  <p className="text-sm sm:text-base leading-7 text-muted-foreground">
                    {section.body}
                  </p>
                </div>
              ))}
            </Tabs.Content>

            {hasFeatures && (
              <Tabs.Content
                value="features"
                className="focus-visible:outline-none"
              >
                <ul className="list-disc space-y-3 pl-5 text-sm sm:text-base leading-7 text-muted-foreground marker:text-foreground">
                  {block.bullets!.map((item, index) => (
                    <li key={index}>{item}</li>
                  ))}
                </ul>
              </Tabs.Content>
            )}

            {hasFaq && (
              <Tabs.Content
                value="faq"
                className="space-y-6 focus-visible:outline-none"
              >
                {block.faq.map((item, index) => (
                  <div
                    key={index}
                    className="space-y-2 border-b border-border pb-6 last:border-0 last:pb-0"
                  >
                    <h2 className="text-base sm:text-lg font-semibold text-foreground">
                      {item.q}
                    </h2>
                    <p className="text-sm sm:text-base leading-7 text-muted-foreground">
                      {item.a}
                    </p>
                  </div>
                ))}
              </Tabs.Content>
            )}
          </div>
        </Tabs.Root>

        {block.internalLinks && block.internalLinks.length > 0 && (
          <nav
            className="mt-7 sm:mt-9 flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-border pt-5"
            aria-label="Links relacionados"
          >
            <span className="text-xs sm:text-sm text-muted-foreground">
              Continue explorando
            </span>

            {block.internalLinks.map((link, index) => (
              <Link
                key={index}
                to={link.href}
                className="text-xs sm:text-sm text-foreground underline decoration-border underline-offset-4 transition-colors hover:decoration-foreground"
              >
                {link.label}
              </Link>
            ))}
          </nav>
        )}
      </div>

      {faqLd && (
        <Helmet>
          <script type="application/ld+json">
            {JSON.stringify(faqLd).replace(/</g, "\\u003c")}
          </script>
        </Helmet>
      )}
    </section>
  );
};

export default SEOContentBlock;
