# Wniosek o dostęp do API Minecrafta

Formularz: <https://aka.ms/mce-reviewappid>. Wnioski są przeglądane co tydzień, a kolejne zgłoszenia niczego nie przyspieszają. Najpierw przeczytaj [EULA](https://www.minecraft.net/eula) i [zasady](https://www.minecraft.net/usage-guidelines), bo pytanie 1 wymaga tego potwierdzenia.

| Pytanie | Odpowiedź |
|---|---|
| 1. EULA and Usage Guidelines | `Yes`, po przeczytaniu |
| 2. Contact Information | e-mail konta, na którym zarejestrowano aplikację (Mojang porównuje go z portalem Azure) |
| 3. Type of request | `New AppID for Approval` |
| 4. Application Name | `Lisek Launcher` |
| 5. Application ID | „Application (client) ID” z Entra |
| 6. Tenant ID | „Directory (tenant) ID” z Entra |
| 7. Website | `https://github.com/LisiastyCWKS/lisek-launcher-releases` |

## 8. Justification

> Lisek Launcher is a free desktop launcher for Minecraft: Java Edition on Windows, macOS and Linux. It helps players manage separate profiles with mod loaders and mods from Modrinth and CurseForge.
>
> We need access to the Minecraft Services API to sign players in with their own Microsoft account (authorization code flow with PKCE in the system browser), to read their Java Edition profile, and to change their skin when they ask for it. Release builds do not start the game until the player has signed in and the API has returned a Java Edition profile for that account. There is no option to enter a custom username or to bypass authentication.
>
> Tokens are stored only on the player's device, encrypted with a key kept in the system credential store. They are sent only to Microsoft, Xbox Live and Mojang services. Game files are downloaded from the official Mojang servers and are not redistributed.

## 9. Any other information

> The application is a public client and uses no client secret. If the device has no internet connection, a player who has signed in before can start the game with the saved session for singleplayer. The launcher is not an official Minecraft product and says so in the application and on its website.
