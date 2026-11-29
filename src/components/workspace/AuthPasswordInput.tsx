import PasswordInput from "@/components/ui/PasswordInput";

type Props = {
  label: string;
  name: string;
  autoComplete: string;
  minLength: number;
  maxLength: number;
};

export default function AuthPasswordInput({
  label,
  name,
  autoComplete,
  minLength,
  maxLength,
}: Props) {
  return (
    <label>
      {label}
      <PasswordInput
        name={name}
        required
        minLength={minLength}
        maxLength={maxLength}
        autoComplete={autoComplete}
      />
    </label>
  );
}
