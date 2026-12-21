import type { ReactNode } from "react";
import { ScaffoldEthAppWithProviders } from "~~/components/ScaffoldEthAppWithProviders";
import "@fontsource-variable/manrope";
import "./style.css";
export const metadata = {
  title: "Кворум · Голосование",
  description: "Открытый опрос учебной группы в локальной сети Hardhat.",
};
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="ru">
      <body>
        <ScaffoldEthAppWithProviders>{children}</ScaffoldEthAppWithProviders>
      </body>
    </html>
  );
}
