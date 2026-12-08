import { Fact } from "@/components/fact";
import { HeadedSection } from "@/components/headed-section";
import { dependencyTargets } from "@/entities/manifest/utils/argument-targets";
import { DeclarationPage, TypeFacts } from "@/features/declaration/components/declaration-page";
import { FunctionDetails, MiddlewaresFact } from "@/features/declaration/components/function-details";
import type { Effect, Manifest } from "@/protocol.gen";

export function EffectPage({ effect, manifest }: { effect: Effect; manifest: Manifest }) {
  return (
    <DeclarationPage
      kind="effect"
      name={effect.name}
      doc={effect.doc}
      facts={
        <>
          <TypeFacts type={effect.type} version={effect.version} />
          <Fact term="Category">
            <code className="font-mono">{effect.category}</code>
          </Fact>
        </>
      }
    >
      <HeadedSection title="Handler">
        <FunctionDetails fn={effect.handler} targets={dependencyTargets(manifest)}>
          <MiddlewaresFact kind="effect-middleware" names={effect.middlewares} manifest={manifest} />
        </FunctionDetails>
      </HeadedSection>
    </DeclarationPage>
  );
}
