export function databaseConfigured(url: string | undefined): url is string {
  return (
    !!url?.trim() && !/\[(?:YOUR-DATABASE-PASSWORD|PROJECT-REF)\]/i.test(url)
  );
}
