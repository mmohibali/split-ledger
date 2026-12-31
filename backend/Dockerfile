FROM mcr.microsoft.com/dotnet/sdk:8.0 AS build
WORKDIR /src

COPY src/SplitLedger.Api/SplitLedger.Api.csproj src/SplitLedger.Api/
RUN dotnet restore src/SplitLedger.Api/SplitLedger.Api.csproj

COPY src/SplitLedger.Api/ src/SplitLedger.Api/
RUN dotnet publish src/SplitLedger.Api/SplitLedger.Api.csproj -c Release -o /app/publish --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:8.0 AS runtime
WORKDIR /app
ENV ASPNETCORE_URLS=http://+:8080
EXPOSE 8080

COPY --from=build /app/publish ./
ENTRYPOINT ["dotnet", "SplitLedger.Api.dll"]