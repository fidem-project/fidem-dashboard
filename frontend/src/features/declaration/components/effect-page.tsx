import { Fact } from "@/components/fact";
import { HeadedSection } from "@/components/headed-section";
import { useManifestLinks } from "@/entities/manifest/hooks/manifest-links";
import { dependencyTargets } from "@/entities/manifest/utils/argument-targets";
import { DeclarationPage, TypeFacts } from "@/features/declaration/components/declaration-page";
import { FunctionDetails } from "@/features/declaration/components/function-details";
import { RunOrder } from "@/features/declaration/components/run-order";
import { effectRunOrder } from "@/features/declaration/utils/run-order";
import type { Effect, Manifest } from "@/protocol.gen";

/** The page of an effect: its handler with what its parameters get, then what runs for the effect. */
export function EffectPage({ effect, manifest }: { effect: Effect; manifest: Manifest }) {
  const links = useManifestLinks();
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
        <FunctionDetails fn={effect.handler} targets={dependencyTargets(manifest)} />
        <RunOrder label={`the effect ${effect.name}`} steps={effectRunOrder(effect, manifest, links)} />
      </HeadedSection>
    </DeclarationPage>
  );
}
