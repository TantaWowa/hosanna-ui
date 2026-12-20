import { AbstractAsyncHandler, command, commandCategory } from '@hs-src/hosanna-ui/async/AbstractAsyncHandler';
import { AsyncCommandState, type IAsyncCommand, type IAsyncEvent } from '@hs-src/hosanna-ui/async/AsyncApi';
import type { Movie } from '@hs-src/app/Movie';

// Return new objects on each load. The last pair trades places, then film 47
// leaves the grid only. Both rows still use the same stable IDs.
function catalog(category: string, worker: string): Movie[] {
  const results: Movie[] = [];
  if (category === 'Archive') return results;
  const titles = ['Northern sky', 'Redwoods', 'Low tide', 'Night train'];
  const art = ['aurora', 'forest', 'ocean', 'city'];
  const revised = category === 'Revised' || category === 'Shelf only';
  for (let i = 1; i <= 48; i++) {
    let film = i;
    if (revised && i === 47) film = 48;
    if (revised && i === 48) film = 47;
    const key = (film - 1) % 4;
    let title = titles[key] + ' ' + film;
    if (film === 47 && revised) title = 'High tide 47';
    results.push({
      id: 'film-' + film,
      title,
      poster: 'pkg:/assets/images/starter/' + art[key] + '.jpg',
      inGrid: category !== 'Shelf only' || film !== 47,
      category,
      worker,
    });
  }
  return results;
}

@commandCategory('Catalog')
export class MovieCommands extends AbstractAsyncHandler {
  private tried = false;

  @command('LoadMovies')
  loadMovies(request: IAsyncCommand<string>) {
    const id = request.id;
    const category = request.args ?? 'Coast';
    const worker = this.manager.taskId;
    const fail = category === 'Premieres' && !this.tried;
    if (category === 'Premieres') this.tried = true;
    let delay = 700;
    if (category === 'Revised' || category === 'Shelf only') delay = 2400;
    if (category === 'Storm') delay = 5600;
    const tag = worker + ' ' + id + ' ' + category;
    console.info('CATALOG_START ' + tag);
    const timer = setTimeout(() => {
      console.info('CATALOG_FINISH ' + tag);
      if (fail) {
        this.complete({ id, state: AsyncCommandState.Failed, data: 'Premieres unavailable' });
        return;
      }
      const event: IAsyncEvent<Movie[]> = { id, state: AsyncCommandState.Completed, data: catalog(category, worker) };
      this.complete(event);
    }, delay);
    const token = request.cancellationToken;
    if (token) {
      token.onCancel = () => {
        console.info('CATALOG_CANCEL ' + tag);
        // Simulate an operation that cannot be interrupted. Its late result must be ignored.
        if (category !== 'Storm') clearTimeout(timer);
      };
    }
  }
}
