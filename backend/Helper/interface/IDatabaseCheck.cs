namespace backend.Helper;

public interface IDatabaseCheck
{
    public Task CheckMigrations();
}