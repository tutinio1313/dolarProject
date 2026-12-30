# Worker summary

## Definition
This worker will pull the current USD rate exchanges every 5min between 8AM to 5PM.

## How does it works?
It's a .NET console app which will trigger a worker every 5min, it will call APIService and check the latest exchanges rates and push into a Postgres DB and a Valkey instance available to check just the latest exchanges.


## Example of what we got from the API