import { useId, useState } from 'react';
import { Button } from '~/components/ui/button';
import { Checkbox } from '~/components/ui/checkbox';
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '~/components/ui/combobox';
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
  FieldTitle,
} from '~/components/ui/field';
import { Input } from '~/components/ui/input';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from '~/components/ui/input-group';
import { NativeSelect, NativeSelectOption } from '~/components/ui/native-select';
import { RadioGroup, RadioGroupItem } from '~/components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '~/components/ui/select';
import { Slider } from '~/components/ui/slider';
import { Switch } from '~/components/ui/switch';
import { Textarea } from '~/components/ui/textarea';

const TEAMS = ['Boston Bruins', 'Buffalo Sabres', 'Colorado Avalanche', 'Dallas Stars'];
const SCORING = { points: 'Points', categories: 'Categories' };

export function FormsSample() {
  const id = useId();
  const [weight, setWeight] = useState(60);
  return (
    <form className="max-w-2xl" onSubmit={(event) => event.preventDefault()}>
      <FieldGroup>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor={`${id}-name`}>Projection name</FieldLabel>
            <Input id={`${id}-name`} maxLength={60} aria-describedby={`${id}-name-hint`} />
            <FieldDescription id={`${id}-name-hint`}>Up to 60 characters.</FieldDescription>
          </Field>
          <Field data-invalid>
            <FieldLabel htmlFor={`${id}-taken`}>Projection name</FieldLabel>
            <Input
              id={`${id}-taken`}
              maxLength={60}
              defaultValue="My league"
              aria-invalid
              aria-describedby={`${id}-taken-error`}
            />
            <FieldError id={`${id}-taken-error`}>You already have one with this name.</FieldError>
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-teams`}>Teams (NativeSelect)</FieldLabel>
            <NativeSelect id={`${id}-teams`} className="w-full" defaultValue="12">
              <NativeSelectOption value="10">10</NativeSelectOption>
              <NativeSelectOption value="12">12</NativeSelectOption>
              <NativeSelectOption value="14">14</NativeSelectOption>
            </NativeSelect>
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-scoring`}>Scoring (Select)</FieldLabel>
            <Select items={SCORING} defaultValue="points">
              <SelectTrigger id={`${id}-scoring`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {Object.entries(SCORING).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-team`}>Team (Combobox)</FieldLabel>
            <Combobox items={TEAMS}>
              <ComboboxInput id={`${id}-team`} placeholder="Any team" />
              <ComboboxContent>
                <ComboboxEmpty>No team matches.</ComboboxEmpty>
                <ComboboxList>
                  {(team: string) => (
                    <ComboboxItem key={team} value={team}>
                      {team}
                    </ComboboxItem>
                  )}
                </ComboboxList>
              </ComboboxContent>
            </Combobox>
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-goal`}>Goal</FieldLabel>
            <InputGroup>
              <InputGroupInput
                id={`${id}-goal`}
                inputMode="decimal"
                defaultValue="3"
                maxLength={6}
              />
              <InputGroupAddon align="inline-end">
                <InputGroupText>pts</InputGroupText>
              </InputGroupAddon>
            </InputGroup>
          </Field>
        </div>
        <Field>
          <FieldTitle>
            Weight of last season
            <span className="ml-auto font-normal text-muted-foreground tabular-nums">
              {weight}%
            </span>
          </FieldTitle>
          <Slider
            aria-label="Weight of last season"
            value={weight}
            onValueChange={(value) => setWeight(Number(value))}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-notes`}>Notes</FieldLabel>
          <Textarea id={`${id}-notes`} maxLength={500} />
        </Field>
        <FieldSet>
          <FieldLegend>Start from</FieldLegend>
          <RadioGroup defaultValue="model" className="sm:grid-cols-2">
            {[
              ['model', 'SlapStat projections', 'The model, updated daily.'],
              ['last', 'Last season', 'What every player did.'],
            ].map(([value, name, hint]) => (
              <FieldLabel key={value} htmlFor={`${id}-${value}`}>
                <Field orientation="horizontal">
                  <FieldContent>
                    <FieldTitle>{name}</FieldTitle>
                    <FieldDescription>{hint}</FieldDescription>
                  </FieldContent>
                  <RadioGroupItem id={`${id}-${value}`} value={value} />
                </Field>
              </FieldLabel>
            ))}
          </RadioGroup>
        </FieldSet>
        <Field orientation="horizontal">
          <Checkbox id={`${id}-goalies`} defaultChecked />
          <FieldLabel htmlFor={`${id}-goalies`}>Include goalies</FieldLabel>
        </Field>
        <Field orientation="horizontal">
          <Switch id={`${id}-share`} defaultChecked />
          <FieldLabel htmlFor={`${id}-share`}>Anyone with the link can see it</FieldLabel>
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="ghost">Cancel</Button>
          <Button type="submit">Save</Button>
        </div>
      </FieldGroup>
    </form>
  );
}
