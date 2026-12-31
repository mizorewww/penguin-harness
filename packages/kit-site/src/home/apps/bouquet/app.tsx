// A florist's order: the bouquet, what is in it, what goes on the card, and when it is there.
import { Button, Card, Field, FieldLabel, Input, Item, ItemActions, ItemContent, ItemGroup, ItemMedia, ItemTitle, Separator, useKitLocale, type KitLocale } from "@prismshadow/penguin-kit"

import { Bouquet as Drawing, Flower, type Kind, type Stem } from "./art"

const en = {
  who: "For Lena’s birthday",
  names: { peony: "Peony", ranunculus: "Ranunculus", tulip: "Tulip", anemone: "Anemone", cornflower: "Cornflower", scabiosa: "Scabious", eucalyptus: "Eucalyptus" } as Record<Kind, string>,
  card: "On the card",
  wish: "Happy birthday, Lena",
  cost: "$286",
  send: "Send at 4:30 pm",
}
const TEXT: Record<KitLocale, typeof en> = {
  en,
  zh: {
    who: "小满的生日花",
    names: { peony: "芍药", ranunculus: "花毛茛", tulip: "郁金香", anemone: "银莲花", cornflower: "矢车菊", scabiosa: "蓝盆花", eucalyptus: "尤加利" },
    card: "卡片上写",
    wish: "小满，生日快乐",
    cost: "¥286",
    send: "16:30 送到",
  },
}

/** From the middle outward; the branches have places of their own. */
const FLOWERS: Kind[] = ["peony", "anemone", "ranunculus", "cornflower", "peony", "tulip", "scabiosa", "anemone", "ranunculus", "peony", "cornflower", "tulip", "scabiosa", "peony", "anemone", "ranunculus", "cornflower", "tulip", "scabiosa"]
const STEMS: Stem[] = [...Array.from({ length: 6 }, (_, slot) => ({ id: 100 + slot, kind: "eucalyptus" as Kind, slot })), ...FLOWERS.map((kind, slot) => ({ id: slot, kind, slot }))]
const LIST: Kind[] = ["peony", "ranunculus", "tulip", "anemone"]

export function Bouquet() {
  const t = TEXT[useKitLocale()]
  return (
    <Card className="grid gap-0 overflow-hidden p-0 @4xl/page:grid-cols-[3fr_2fr]">
      <div className="bg-[#ffcf3f] px-6 pt-10">
        <Drawing stems={STEMS} className="mx-auto h-96 w-full @4xl/page:h-120" />
      </div>
      <div className="flex flex-col gap-6 p-6 @4xl/page:p-8">
        <h3 className="text-2xl font-semibold">{t.who}</h3>
        <ItemGroup>
          {LIST.map((kind) => (
            <Item key={kind} size="sm">
              <ItemMedia><Flower kind={kind} className="size-8" /></ItemMedia>
              <ItemContent><ItemTitle>{t.names[kind]}</ItemTitle></ItemContent>
              <ItemActions>{FLOWERS.filter((k) => k === kind).length}</ItemActions>
            </Item>
          ))}
        </ItemGroup>
        <Field>
          <FieldLabel>{t.card}</FieldLabel>
          <Input readOnly value={t.wish} />
        </Field>
        <Separator className="mt-auto" />
        <div className="flex items-center justify-between">
          <p className="text-4xl font-semibold tracking-tight">{t.cost}</p>
          <Button size="lg">{t.send}</Button>
        </div>
      </div>
    </Card>
  )
}
