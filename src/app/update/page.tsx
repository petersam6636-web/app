import { Redirect, type Href } from "expo-router";

export default function UpdatePage() {
  return <Redirect href={"/home?view=update" as Href} />;
}