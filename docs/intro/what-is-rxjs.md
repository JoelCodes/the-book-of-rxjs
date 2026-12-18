# What is RxJS, and Why Do I Care?

::: info Draft in progress
This chapter is being rewritten. The original draft is archived here: [What is RxJS, and Why Do I Care?](/archived/guide/what-is-rxjs).
:::

All right, let's get to business.  What is RxJS?

> RxJS is a library for orchestrating different sources of data and events together.  It uses concepts from Functional Reactive Programming to create flows that are efficient, testable, and error-resistant.

That's fine and all, but maybe a better question is this: what's the right place to use RxJS?  What problem does it actually solve?

RxJS is a really great tool when:

* Your intuition around the app is naturally "streams of data."
* There is a need for error-recovery and retry.
* There's high volatility in an app, like frequent interruptions of data flows because of changing user interaction, and you want to make sure you don't have memory leaks hanging around.
* You just want to develop some intuitions around event-based programming.

The big idea of ReactiveX / RxJS goes like this:  
  
* An Observable represents a stream of data or events.  This is *the* big abstraction of RxJS.  Observables can be transformed or combined to create new Observables.
* An Observer represents the work you want to do with those data or events.
* A Subscription represents one Observer consuming one Observable.

## An Example, Maybe?

Okay, let's do a really basic example, the classic button counter.  Here's an Rx-free version of this.

<RunRxDom>

```html   
<button id="minusBtn">-</button>&nbsp;
<span id="outSpn">0</span>&nbsp;
<button id="plusBtn">+</button>&nbsp;
```

```js
minusBtn.addEventListener('click', () => {
  outSpn.textContent = `${parseInt(outSpn.textContent) - 1}`
});
plusBtn.addEventListener('click', () => {
  outSpn.textContent = `${parseInt(outSpn.textContent) + 1}`
});
```

</RunRxDom>

Okay, not necessarily bad, but we are using the `textContent` to hold the value, and we're using `parseInt` to turn it back into a number.  How would we Rx-ify this?

> Throughout this and all the other examples, I'm going to end variable and parameter names of Observables with the `$` sign for clarity's sake.  Observables of Observables will have a double dollar, like `stream$$`.

If I know that I want to end up with a stream of the running count, then I want to do these intermediate steps.  I'm going to display these with marble diagrams, which help us envision each intermediate observable.

First, I get two streams of click events, one from each button.

<Marble label="const plusBtnClick$ = fromEvent(plusBtn, 'click')" diagram="---c----c-c-----c" />
<Marble label="const minusBtnClick$ = fromEvent(minusBtn, 'click')" diagram="-----c------c----" />

Next, I transform from clicks into "how much does the count change by", i.e. (+ 1 for the plus button, - 1 for the minus button).  For this, I'll use the `map` function, just like we'd do with arrays.

<Marble label="const plusOne$ = plusBtnClick$.pipe(map(() => 1))" :values="{c: '+1'}" diagram="---c----c-c-----c" />
<Marble label="const minusOne$ = minusBtnClick$.pipe(map(() => -1))" :values="{c: '-1'}" diagram="-----c------c----" />

Now, we `merge` those together into 1 stream.  There are a lot of ways to combine Observables similar to combining arrays, but this one makes sure we're listening to both Observables at the same time, interleaving their results.

<Marble label="const plusOrMinusOne$ = merge(plusOne$, minusOne$)" :values="{a: '+1', b: '-1'}" diagram="---a-b--a-a-b---a" />

To do a running tally or aggregate, we can use `scan`, which works a lot like `reduce`, but instead of waiting until the end to give you a result, it issues the aggregate results as we go.  We're also going to `startWith(0)`, which... you know...

<Marble label="const runningCount$ = plusOrMinusOne$.pipe(scan((a,b) => a + b, 0), startWith(0))" :values="{a: 0, b: 1, c: 0, d: 1, e: 2, f: 1, g: 2}" diagram="a--b-c--d-e-f---g" />

This gives us a stream of that running tally.  Here's the code for that.


```ts
const runningCount$ = merge(
  // Gather the click events from the plusBtn, map them to +1
  fromEvent(plusBtn, 'click').pipe(map(() => 1)),
  // Gather the click events from the minusBtn, map them to -1
  fromEvent(minusBtn, 'click').pipe(map(() => -1)),
).pipe(// We now have a stream of +1 or -1 events.
  // Use a reducer to keep a running total, starting from 0.
  scan((count, plusOrMinusOne) => count + plusOrMinusOne, 0)
);
```

From here, it's just a matter of writing what we want this to do, in this case, update the `textContent` of the span.

```ts
runningCount$.subscribe((count) => {
  outSpn.textContent = `${count}`; 
});
```

<RunRxDom>

```js
merge(
  fromEvent(plusBtn, 'click').pipe(map(() => 1)),
  fromEvent(minusBtn, 'click').pipe(map(() => -1)),
).pipe(
  scan((count, plusOrMinusOne) => count + plusOrMinusOne, 0),
).subscribe((count) => {
  outSpn.textContent = `${count}`; 
});
```

```html   
<button id="minusBtn">-</button>&nbsp;
<span id="outSpn">0</span>&nbsp;
<button id="plusBtn">+</button>
```

</RunRxDom>

## Paint Me A Picture

So, that's a lot of meat for one example, so let's try an interaction more in RxJS's wheelhouse.  I'm going to create a little drawing program using SVG polyline.  I'm going to use `offsetX` and `offsetY` from the pointers to determine the proper X and Y on the SVG.

To demonstrate the power of RxJS here, it's worth noting that `fromEvent` doesn't add an event listener until there's a subscription to it.  They're **lazy** in that way. So, I'm gonna have an outline of listening to mouseDown, mouseMove, and mouseUp events that works like this:  

1. First, I'm just listening to mouseDown events.  Nothing else.
2. When I get a mouseDown event, I'm going to start listening to mouseMove and mouseUp events.
3. When I get a mouseMove event, I'll update the `points` attribute of the polyline.
4. When I get a mouseUp event, I'll stop listening to mouseMove and mouseUp events, and just go back to listening to mouseDown events.

If I wrote this in vanilla JavaScript, it would look something like this.

```js
function onMouseDown(mouseDownEvent){
  let points = `${mouseDownEvent.offsetX} ${mouseDownEvent.offsetY}`
  
  function onMouseMove(mouseMoveEvent){
    points += ` ${mouseMoveEvent.offsetX} ${mouseMoveEvent.offsetY}`;
    line.setAttribute('points', points);
  }
  
  function onMouseUp(mouseUpEvent){
    svg.removeEventListener('mouseup', onMouseUp);
    svg.removeEventListener('mousemove', onMouseMove);
  }
  
  line.setAttribute('points', points);
  svg.addEventListener('mouseup', onMouseUp);
  svg.addEventListener('mousemove', onMouseMove);
}

svg.addEventListener('mousedown', onMouseDown);
```

But that's a lot of stuff to take care of.  And it won't work great for touch if a new `mousedown` event happens before we receive `mouseup`, or if we want to reconfigure this to have more than one line going at once.

In an Rx-friendly version, we can compose our streams together.  We'll start with an outline like this:  

```ts
const mouseDown$ = fromEvent(svg, 'mousedown');
const mouseMove$ = fromEvent(svg, 'mousemove');
const mouseUp$ = fromEvent(svg, 'mouseup');

mouseDown$.pipe(
  switchMap(mouseDownEvent => 
    mouseMove$.pipe(takeUntil(mouseUp$))
  )
);
```

So, let's do the marble thing again. 

<Marble label="const mouseDown$ = fromEvent(svg, 'mousedown')" diagram="--d-----------d----" />
<Marble label="const mouseMove$ = fromEvent(svg, 'mousemove')" diagram="m---m-m-m---m---m-m" />
<Marble label="const mouseUp$ = fromEvent(svg, 'mouseup')" diagram="-----------u-------" />

We're going to start by only listening to the mouseDown events, but when that happens, we're going to create a new Observable of the mousemove events.  We now have an Observable of Observables.  I'm going to include a `merge` of the parent events for reference just so you can see what results.

<Marble label="merge(mouseDown$, mouseMove$, mouseUp$)" diagram="m-d-m-m-m--um-d-m-m"/>
<Marble label="mouseDown$.pipe(map(md => mouseMove$.pipe(startWith(md))))" :values="{a: '', b: ''}" :inners="{a: 'd-m-m-m---m---m-m', b: 'd-m-m'}" diagram="--a-----------b----" />

You can see that that first Observable keeps going into the next one.  Let's also use `takeUntil(mouseUp$)` to end that inner Observable on a mouseUp event.

<Marble label="merge(mouseDown$, mouseMove$, mouseUp$)" diagram="m-d-m-m-m--um-d-m-m"/>
<Marble label="mouseDown$.pipe(map(md => mouseMove$.pipe(startWith(md), takeUntil(mouseUp$))))" :values="{a: '', b: ''}" :inners="{a: 'd-m-m-m--|', b: 'd-m-m'}" diagram="--a-----------b----" />

So far, these inner Observables represent a sequence of `PointerEvent` objects, each with their own X and Y coordinate.  We're going to use the `offsetX` and `offsetY` in this case to do the drawing, so let's `map` that.

<Marble label="mouseDown$.pipe(map(md => mouseMove$.pipe(startWith(md), takeUntil(mouseUp$), map(ev => `${ev.offsetX} ${ev.offsetY}`))))" :values="{a: '', b: '', c: '1 1', d: '1 2', e: '3 4', f: '5 6', g: '3 7', h: '6 8', i: '10 13'}" :inners="{a: 'c-d-e-f--|', b: 'g-h-i'}" diagram="--a-----------b----" />

Now, I want to use `scan` on these inner Observables to make my points array.

<Marble label="mouseDown$.pipe(map(md => mouseMove$.pipe(startWith(md), takeUntil(mouseUp$), map(ev => `${ev.offsetX} ${ev.offsetY}`), scan((points, point) => points ? `${points},${point}` : point, ''))))" :values="{a: '', b: '', c: '1 1', d: '1...2', e: '1...4', f: '1...6', g: '3 7', h: '3...8', i: '3...13'}" :inners="{a: 'c-d-e-f--|', b: 'g-h-i'}" diagram="--a-----------b----" />


In the same way that we can use `flatMap` to "flatten" an array of arrays into one array, there are a few versions of that for Observables.  There's a couple of different variations because... reasons, but for now we'll use `switchMap`.  Now instead of an Observable of Observables of points arrays, we have an Observable of points arrays.

<Marble label="mouseDown$.pipe(switchMap(md => mouseMove$.pipe(startWith(md), takeUntil(mouseUp$), map(ev => `${ev.offsetX} ${ev.offsetY}`), scan((points, point) => points ? `${points},${point}` : point, ''))))" :values="{a: '', b: '', c: '1 1', d: '1...2', e: '1...4', f: '1...6', g: '3 7', h: '3...8', i: '3...13'}" diagram="--c-d-e-f-----g-h-i" />


Now, we can add the logic to get a stream of "points" that'll look like "1 1", "1 1,3 5", "1 1,3 5,56 34" and so forth.  Then we just update the polyline to have these.  When there's a new `mouseDown` event, we have a new line.

<RunRxDom>

```js
const mouseDown$ = fromEvent(svg, 'mousedown');
const mouseMove$ = fromEvent(svg, 'mousemove');
const mouseUp$ = fromEvent(svg, 'mouseup');

// We start capture with a mouse down on the SVG.
mouseDown$.pipe(
  // Start a new stream.
  switchMap((mouseDownEvent) => 
    // Now, we're capturing mouse moves.
    mouseMove$.pipe(
      // We're going to start the new stream with that mouseDown event
      startWith(mouseDownEvent),
      // We're going to end the stream if there's a mouseUp event
      takeUntil(mouseUp$),
      // Convert the mousedown and mousemove events to "X Y" strings
      map(event => `${event.offsetX} ${event.offsetY}`),
      // And lets concatenate those strings together, 
      // releasing the points as we go.
      // Also, let's release with the first string if there's no agg.
      scan((points, point) => points ? `${points},${point}` : point, ''),
    )
  )
).subscribe((points) => {
  // Take the line and change its "points" attribute.
  line.setAttribute('points', points);
});
```

```html   
<svg id='svg'
    width='100%'
    style='aspect-ratio: 4 / 3; background: rgba(128, 128, 128, 0.15); border-radius: 6px'>
  <polyline id='line' stroke='hotpink' fill='none' stroke-width='2'/>
</svg>
```

</RunRxDom>

If we wanted to, we could add all sorts of cool features to this.  We could add the `performance.now()`, figure out how fast the mouse is moving, and use that to make lines thicker or thinner.  We could track multiple pointers at the same time, using `pointerId` to distinguish which mouseMove and mouseUp events correlate with which initial mouseDown.

## And So Much More...
There's more where that came from, but here's where I hope you are.  Maybe you're convinced that RxJS is worth exploring, or at least you're like, "cool, I get where this would be handy."  It's the right tool for certain jobs, especially ones with really intricate interaction.  If you want to learn more, we're going to go through ALL OF IT.  Every class, function, constant, and type.  There'll be articles.  There'll be demo projects.  
  
So if you're feeling like, "Yeah, I could figure this out if I want to,"  then this book is ready to be your guide.