import { useParams } from "react-router";

/** Shows which page of the role a route opens and for which entry, until the page itself is written. */
export function RouteStub({ title }: { title: string }) {
  const { name } = useParams();
  return (
    <>
      <h2 className="text-xl font-semibold">{title}</h2>
      {name !== undefined && <p className="text-muted-foreground mt-2">{name}</p>}
    </>
  );
}
